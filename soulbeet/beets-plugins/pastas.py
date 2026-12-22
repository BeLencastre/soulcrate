"""pastas — plugin beets que decide o nome das pastas de Gênero, Subgênero e Artista.

Problema: o caminho usava o gênero e o artista do jeito que vinham no arquivo.
  - Faixa em colaboração ("KUKO, 9inebro, NEUF") criava uma pasta só para ela,
    ao lado da pasta "KUKO".
  - O mesmo gênero escrito de vários jeitos virava várias pastas:
    "Hard Dance / Hardcore / Neo Rave", "Hard Dance;Hardcore;Neo Rave",
    "Psy-Trance" e "psytrance", "Techno (Peak Time / Driving)" e "Techno".

O plugin oferece estes campos para o `paths:` do config.yaml:
  $genero_pasta           o gênero da faixa, sempre um nome da lista fechada ("_Sem Genero" quando
                          nenhuma fonte diz um gênero da lista)
  $subgenero_pasta        o subgênero da faixa, ou vazio quando não se sabe ou quando o nível de
                          subgênero do disco está desligado (a faixa fica direto na pasta do gênero)
  $artista_pasta          o primeiro artista da faixa
  $albumartista_pasta     o primeiro artista do álbum
  $organizar_por_artista  "1" quando cada artista tem a sua pasta dentro do gênero,
                          "0" quando as faixas ficam direto na pasta do gênero

A organização é escolhida no app (Suas músicas → Organizar), que a grava em /data/pastas.json:
  {"disco": "genero-artista" | "genero", "rekordbox": ..., "subgenero": {"disco": bool, "rekordbox": bool}}
O plugin só usa "disco" e "subgenero.disco"; "rekordbox" é do app (a árvore de playlists do Rekordbox).
Sem o arquivo, com ele ilegível ou sem uma chave, valem os padrões: "genero-artista" e subgênero
desligado (o jeito de sempre). Contrato nos dois lados: app/src/shared/organizacao.ts.

Gênero e subgênero (ADR 0007 e 0008). Só a lista de beatport-generos.json cria pasta (e os nomes de
`pastas.apelidos` do config.yaml, que são escolha de quem os escreveu). `classificar` decide pela
primeira fonte que responder:
  1. a escolha do DJ: a da faixa (campos genero_manual e subgenero_manual do banco) e, depois, a regra
     do artista (/data/generos-por-artista.json, que o app grava e vale também para o que for importado);
  2. o Beatport, se há conta conectada (BEATPORT_USERNAME e BEATPORT_PASSWORD no ambiente) e a faixa
     tem a resposta guardada;
  3. a tag, traduzida para a lista;
  4. nenhuma: "_Sem Genero".
O caminho é sempre calculado das fontes atuais. O resultado também fica guardado no BANCO do beets
(nunca na tag), nos campos genero_resolvido, subgenero_resolvido e origem_resolvida: é o que o app
mostra e o que a árvore do Rekordbox usa.

Na importação, um estágio consulta o Beatport (uma vez por faixa) e grava beatport_id,
beatport_genero, beatport_subgenero, beatport_situacao, beatport_em e o resultado. Uma falha do
Beatport nunca impede a importação. Os subcomandos são do app (formato em docs/apis-da-stack.md):
  beatport-testar                             testa a conta
  beatport-classificar                        recalcula todas as faixas, consultando o que falta
  genero-recalcular                           recalcula todas as faixas, sem rede
  genero-escolher GENERO SUBGENERO|- ID...    grava a escolha do DJ
  genero-desfazer ID...                       apaga a escolha: volta a classificação automática
  genero-revisar                              só lê: que arquivos o `beet move` mudaria de lugar

Só o nome da pasta muda: as tags do arquivo (gênero e artista) ficam como estão.
As regras são funções puras (sem beets) para poderem ser testadas sem o contêiner.
"""

import datetime
import importlib.util
import json
import os
import re
import sys
import unicodedata
from collections import namedtuple

from beets import ui
from beets.plugins import BeetsPlugin

SEM_GENERO = "_Sem Genero"
# Só para reconhecer o que uma versão antiga gravou no banco: deixou de ser pasta (ADR 0008).
SEM_SUBGENERO_ANTIGO = "_Sem Subgenero"

# O app grava a escolha aqui (soulbeet/data/pastas.json na pasta do Soulcrate). É dado do
# usuário: a atualização dos arquivos da stack não toca nele.
ARQUIVO_DA_ORGANIZACAO = "/data/pastas.json"
# As regras por artista que o DJ criou no app, também dado do usuário.
ARQUIVO_DAS_REGRAS = "/data/generos-por-artista.json"
ORGANIZACAO_PADRAO = "genero-artista"
ORGANIZACOES = ("genero-artista", "genero")

# Separadores de uma lista de gêneros dentro de um único texto. O hífen sem
# espaço (Psy-Trance, Hip-Hop) e o "&" (Drum & Bass) fazem parte do nome.
_SEPARADORES_DE_GENERO = re.compile(r"\s*(?:[;,/|\\_]|\s-\s)\s*")
_ENTRE_PARENTESES = re.compile(r"\s*[\(\[][^\)\]]*[\)\]]")
# "djsoundtop.com", "https://site": o gênero foi preenchido com o site de onde o arquivo veio.
_PARECE_SITE = re.compile(r"https?|www\.|\.(?:com|net|org|info|ru|io|fm)\b", re.I)
_EMENDA_CAMEL = re.compile(r"(?<=[a-z])(?=[A-Z])")

# Separadores de artistas. "&" e "and" ficam de fora de propósito: "Above & Beyond",
# "Chase & Status", "Aly & Fila" são um artista só. A barra só separa com espaço dos
# dois lados ("AC/DC" é um artista).
_SEPARADORES_DE_ARTISTA = re.compile(
    r"\s*[,;]\s*|\s+/\s+"
    r"|\s+(?:feat\.?|ft\.?|featuring|vs\.?|x)\s+",
    re.I,
)
_PARTICIPACAO_ENTRE_PARENTESES = re.compile(r"\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s[^\)\]]*[\)\]]", re.I)


def chave_do_genero(nome):
    """Chave que junta grafias do mesmo gênero: "Psy-Trance", "psy trance" e "PSY TRANCE" -> "psytrance"."""
    sem_acento = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode("ascii")
    sem_e_comercial = re.sub(r"\s*&\s*|\s+and\s+|\s+n\s+|'n'", " and ", sem_acento.lower())
    return re.sub(r"[^a-z0-9]", "", sem_e_comercial)


def _como_lista(valor):
    if valor is None:
        return []
    if isinstance(valor, str):
        return [valor]
    return [str(v) for v in valor if v is not None]


_QUALIFICADOR = re.compile(r"[\(\[]([^\)\]]*)[\)\]]")


# --- A lista fechada (beatport-generos.json) ---------------------------------------------

ARQUIVO_DA_TAXONOMIA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "beatport-generos.json")

EntradaDeGenero = namedtuple("EntradaDeGenero", "pasta qualificador subgeneros")
# subgenero é None quando não se sabe; origem é uma das ORIGEM_*
Classificacao = namedtuple("Classificacao", "genero subgenero origem")

# De onde veio a classificação (o app traduz; contrato com app/src/shared/generos.ts)
ORIGEM_DJ = "dj"
ORIGEM_ARTISTA = "dj-artista"
ORIGEM_BEATPORT_EXATA = "beatport-exata"
ORIGEM_BEATPORT_APROXIMADA = "beatport-aproximada"
ORIGEM_TAG = "tag"
ORIGEM_NENHUMA = "nenhuma"


def nome_de_pasta_seguro(texto):
    """O texto como nome de uma pasta só (a "/" vira " - "), ou None se não der para usar.

    Recusa o que o disco ou o pendrive (FAT32/exFAT) não aceitam e o que escaparia da pasta:
    "..", barras, `<>:"?*|`, controle, ponto ou espaço nas pontas.
    """
    if not isinstance(texto, str):
        return None
    partes = [p.strip() for p in texto.replace("\\", "/").split("/")]
    nome = " - ".join(partes)
    if not nome or any(not p for p in partes) or nome != nome.strip(" ."):
        return None
    if ".." in nome or re.search(r'[<>:"?*|\x00-\x1f]', nome):
        return None
    return nome


def _nomes_seguros(nomes):
    """chave -> nome de pasta, só dos nomes que servem."""
    seguros = {}
    for nome in nomes or []:
        seguro = nome_de_pasta_seguro(nome)
        if seguro is not None and chave_do_genero(nome):
            seguros[chave_do_genero(nome)] = seguro
    return seguros


class Taxonomia:
    """A lista fechada e as traduções para ela, indexadas pela chave normalizada.

    Só o que está aqui vira nome de pasta: o que o Beatport ou a tag dizem é entrada não confiável.
    """

    def __init__(self, dados=None):
        self.generos = {}  # chave do nome do Beatport -> EntradaDeGenero (subgeneros: só os do Beatport)
        self.qualificadores = {}  # (pasta, chave do qualificador no nome) -> subgênero da família dividida
        self.aliases = {}  # chave do texto -> (pasta, subgênero ou None)
        self.lista = {}  # pasta -> {chave: subgênero}: tudo o que o DJ pode escolher
        self.compostos = set()  # chaves dos nomes com separador dentro ("UK Garage / Bassline")
        self.genericos = set()
        self._pastas = {}  # chave da pasta -> pasta
        self._sozinhos = {}  # chave de um subgênero que só existe num gênero -> (pasta, subgênero)
        if not isinstance(dados, dict):
            return
        for entrada in dados.get("generos") or []:
            self._adicionar_genero(entrada)
        for alias in dados.get("aliases") or []:
            self._adicionar_alias(alias)
        self.genericos = {chave_do_genero(t) for t in dados.get("genericos") or [] if isinstance(t, str)} - {""}
        self._indexar_subgeneros({chave_do_genero(t) for t in dados.get("precisamDoGenero") or [] if isinstance(t, str)})

    @property
    def vazia(self):
        return not self.generos

    def _adicionar_genero(self, entrada):
        if not isinstance(entrada, dict) or not isinstance(entrada.get("nome"), str):
            return
        pasta = nome_de_pasta_seguro(entrada.get("pasta"))
        if pasta is None or not chave_do_genero(entrada["nome"]):
            return
        qualificador = nome_de_pasta_seguro(entrada.get("qualificador"))
        subgeneros = _nomes_seguros(entrada.get("subgeneros"))
        self.generos[chave_do_genero(entrada["nome"])] = EntradaDeGenero(pasta, qualificador, subgeneros)
        self._pastas[chave_do_genero(pasta)] = pasta
        self._lembrar_composto(entrada["nome"])
        da_lista = self.lista.setdefault(pasta, {})
        da_lista.update(subgeneros)
        da_lista.update(_nomes_seguros(entrada.get("acrescimos")))
        if qualificador:
            da_lista[chave_do_genero(qualificador)] = qualificador
        entre_parenteses = _QUALIFICADOR.search(entrada["nome"])
        if qualificador and entre_parenteses:
            self.qualificadores[(pasta, chave_do_genero(entre_parenteses.group(1)))] = qualificador

    def _adicionar_alias(self, alias):
        if not isinstance(alias, dict) or not isinstance(alias.get("texto"), str) or not chave_do_genero(alias["texto"]):
            return
        destino = self.escolha(alias.get("genero"), alias.get("subgenero"))
        if destino is None:
            return
        self.aliases[chave_do_genero(alias["texto"])] = destino
        self._lembrar_composto(alias["texto"])

    def _lembrar_composto(self, nome):
        sem_qualificador = _ENTRE_PARENTESES.sub("", nome)
        if len([p for p in _SEPARADORES_DE_GENERO.split(sem_qualificador) if p]) > 1:
            self.compostos.add(chave_do_genero(sem_qualificador))

    def _indexar_subgeneros(self, precisam_do_genero):
        onde = {}
        for pasta, subgeneros in self.lista.items():
            for chave, subgenero in subgeneros.items():
                onde.setdefault(chave, []).append((pasta, subgenero))
        self._sozinhos = {
            chave: destinos[0] for chave, destinos in onde.items() if len(destinos) == 1 and chave not in precisam_do_genero
        }

    def conhece_genero(self, chave):
        return chave in self._pastas or chave in self.generos

    def escolha(self, genero, subgenero=None):
        """(pasta, subgênero ou None) se os dois são da lista; None se algum não é."""
        if not isinstance(genero, str):
            return None
        pasta = self._pastas.get(chave_do_genero(genero))
        if pasta is None:
            return None
        if not subgenero:
            return pasta, None
        encontrado = self.lista[pasta].get(chave_do_genero(subgenero)) if isinstance(subgenero, str) else None
        return (pasta, encontrado) if encontrado else None

    def traduzir(self, texto):
        """(pasta, subgênero ou None) de um texto de tag com um gênero só; None se ele não é da lista."""
        chave = chave_do_genero(texto)
        if not chave:
            return None
        if chave in self.aliases:
            return self.aliases[chave]
        if chave in self._pastas:
            return self._pastas[chave], None
        if chave in self.generos:
            return self.generos[chave].pasta, self.generos[chave].qualificador
        return self._sozinhos.get(chave)


def carregar_taxonomia(caminho=ARQUIVO_DA_TAXONOMIA):
    """A lista do arquivo; vazia quando ele não existe ou está ilegível (e aí nada é reclassificado)."""
    try:
        with open(caminho, encoding="utf-8") as arquivo:
            return Taxonomia(json.load(arquivo))
    except (OSError, ValueError):
        return Taxonomia()


TAXONOMIA_PADRAO = carregar_taxonomia()


def montar_apelidos(apelidos):
    """chave -> nome da pasta, de `pastas.apelidos` do config.yaml: a única exceção à lista fechada."""
    return {chave_do_genero(str(texto)): str(pasta) for texto, pasta in (apelidos or {}).items() if chave_do_genero(str(texto))}


# --- Tradução da tag -----------------------------------------------------------------------


def _pedacos(generos):
    """Cada nome da tag, na ordem: (texto limpo, texto do qualificador entre parênteses ou None)."""
    for texto in _como_lista(generos):
        achou = _QUALIFICADOR.search(texto)
        qualificador = achou.group(1) if achou else None
        for parte in _SEPARADORES_DE_GENERO.split(_ENTRE_PARENTESES.sub("", texto)):
            parte = re.sub(r"\s+", " ", parte).strip(" .-'\"")
            if not parte or _PARECE_SITE.search(parte) or not chave_do_genero(parte):
                continue
            yield parte, qualificador
            qualificador = None  # o qualificador é do primeiro nome do texto


def _juntar_compostos(pedacos, taxonomia):
    """Refaz os nomes completos que o separador partiu: "UK Garage", "Bassline" -> "UK Garage / Bassline"."""
    juntos = []
    i = 0
    while i < len(pedacos):
        for fim in range(len(pedacos), i + 1, -1):
            nome = " / ".join(p for p, _ in pedacos[i:fim])
            if chave_do_genero(nome) in taxonomia.compostos:
                juntos.append((nome, pedacos[i][1]))
                i = fim
                break
        else:
            juntos.append(pedacos[i])
            i += 1
    return juntos


def _traduzir_parte(parte, apelidos, taxonomia):
    """(pasta, subgênero ou None) de um nome da tag; None quando é genérico ou não é da lista."""
    chave = chave_do_genero(parte)
    if chave in apelidos:
        return taxonomia.escolha(apelidos[chave]) or (apelidos[chave], None)
    destino = taxonomia.traduzir(parte)
    if destino or chave in taxonomia.genericos:
        return destino
    # quem escolheu 'Bouncy': 'Bounce' também quer a tag "Bounce" na pasta Bounce
    if chave in {chave_do_genero(p) for p in apelidos.values()}:
        return next(p for p in apelidos.values() if chave_do_genero(p) == chave), None
    # "HardcoreHardstyleGabberHard Techno": gêneros emendados, só quando o começo é conhecido
    emenda = _EMENDA_CAMEL.split(parte)
    return taxonomia.traduzir(emenda[0]) if len(emenda) > 1 else None


def _subgenero_do_genero(texto, pasta, taxonomia):
    """O subgênero de `pasta` que o texto diz, ou None: "Acid" ao lado de House, "Peak Time Techno" ao lado de Techno."""
    chave = chave_do_genero(texto)
    if (pasta, chave) in taxonomia.qualificadores:
        return None
    if not taxonomia.conhece_genero(chave) and chave in taxonomia.lista.get(pasta, {}):
        return taxonomia.lista[pasta][chave]
    destino = taxonomia.traduzir(texto)
    return destino[1] if destino and destino[0] == pasta else None


def _da_tag(generos, apelidos, taxonomia):
    """(pasta, subgênero ou None) do primeiro nome da tag que é da lista; None se nenhum é."""
    partes = _juntar_compostos(list(_pedacos(generos)), taxonomia)
    for i, (parte, qualificador) in enumerate(partes):
        destino = _traduzir_parte(parte, apelidos, taxonomia)
        if destino is None:
            continue
        pasta, subgenero = destino
        if subgenero is None:
            # o próprio qualificador ou os nomes seguintes: o MusicBrainz costuma trazer o gênero e depois o
            # estilo (["techno", "peak time techno"])
            candidatos = [qualificador or "", *(outra for outra, _ in partes[i + 1 :])]
            subgenero = next(filter(None, (_subgenero_do_genero(c, pasta, taxonomia) for c in candidatos)), None)
        if subgenero is None and qualificador:
            # o da família dividida ("Peak Time / Driving") só vale sem um mais preciso
            subgenero = taxonomia.qualificadores.get((pasta, chave_do_genero(qualificador)))
        return pasta, subgenero
    return None


def _do_beatport(beatport, taxonomia):
    """(pasta, subgênero ou None) do que o Beatport respondeu; None se o gênero não é da lista."""
    if not beatport:
        return None
    genero, subgenero = (list(beatport) + [None, None])[:2]
    if not isinstance(genero, str):
        return None
    entrada = taxonomia.generos.get(chave_do_genero(genero))
    if entrada is None:
        return None
    escolhido = entrada.subgeneros.get(chave_do_genero(subgenero)) if isinstance(subgenero, str) and subgenero else None
    return entrada.pasta, escolhido or entrada.qualificador


def classificar(
    generos_da_tag, beatport=None, manual=None, do_artista=None, exata=False, apelidos=None, taxonomia=TAXONOMIA_PADRAO
):
    """A Classificacao da faixa, da primeira fonte que responder: DJ (faixa, artista), Beatport, tag, nenhuma.

    `manual`, `do_artista` e `beatport` são (gênero, subgênero ou None), ou None sem aquela fonte; uma
    escolha que não é (ou deixou de ser) da lista é ignorada. `exata` diz como o Beatport achou a faixa.
    """
    fontes = (
        (ORIGEM_DJ, taxonomia.escolha(*manual) if manual else None),
        (ORIGEM_ARTISTA, taxonomia.escolha(*do_artista) if do_artista else None),
        (ORIGEM_BEATPORT_EXATA if exata else ORIGEM_BEATPORT_APROXIMADA, _do_beatport(beatport, taxonomia)),
        (ORIGEM_TAG, _da_tag(generos_da_tag, apelidos or {}, taxonomia)),
    )
    for origem, destino in fontes:
        if destino:
            return Classificacao(destino[0], destino[1], origem)
    return Classificacao(SEM_GENERO, None, ORIGEM_NENHUMA)


def primeiro_artista(artistas, artista):
    """O primeiro artista: da lista do MusicBrainz quando ela tem mais de um, senão do texto da tag."""
    lista = [a.strip() for a in _como_lista(artistas) if a and a.strip()]
    if len(lista) > 1:
        # a lista já vem separada pelo MusicBrainz: "Tyler, The Creator" continua inteiro
        return lista[0]
    texto = lista[0] if lista else (artista or "")
    texto = _PARTICIPACAO_ENTRE_PARENTESES.sub("", texto)
    for parte in _SEPARADORES_DE_ARTISTA.split(texto):
        if parte.strip():
            return parte.strip()
    return (artista or "").strip()


Opcoes = namedtuple("Opcoes", "organizacao subgenero_no_disco")
OPCOES_PADRAO = Opcoes(ORGANIZACAO_PADRAO, False)


def opcoes_do_texto(texto):
    """As escolhas do disco que o app grava; cada chave ausente ou inválida vale o padrão."""
    try:
        dados = json.loads(texto) if texto else None
    except ValueError:
        return OPCOES_PADRAO
    if not isinstance(dados, dict):
        return OPCOES_PADRAO
    organizacao = dados.get("disco")
    subgenero = dados.get("subgenero")
    ligado = subgenero.get("disco") if isinstance(subgenero, dict) else None
    return Opcoes(
        organizacao if organizacao in ORGANIZACOES else ORGANIZACAO_PADRAO,
        ligado is True,
    )


def organizacao_do_texto(texto):
    """A organização do disco gravada pelo app; o padrão quando o texto não existe ou não é o esperado."""
    return opcoes_do_texto(texto).organizacao


def ler_opcoes(caminho=ARQUIVO_DA_ORGANIZACAO):
    try:
        with open(caminho, encoding="utf-8") as arquivo:
            return opcoes_do_texto(arquivo.read())
    except OSError:
        return OPCOES_PADRAO


def ler_organizacao(caminho=ARQUIVO_DA_ORGANIZACAO):
    return ler_opcoes(caminho).organizacao


# --- Regras por artista ------------------------------------------------------------------


def chave_do_artista(nome):
    """A mesma pessoa escrita com outras maiúsculas ou espaços. O app faz igual (app/src/shared/generos.ts)."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", nome)).strip().lower()


def regras_do_texto(texto):
    """chave do artista -> (gênero, subgênero ou None); entrada estragada é ignorada."""
    try:
        dados = json.loads(texto) if texto else None
    except ValueError:
        return {}
    artistas = dados.get("artistas") if isinstance(dados, dict) else None
    regras = {}
    for regra in artistas if isinstance(artistas, list) else []:
        if not isinstance(regra, dict) or not isinstance(regra.get("artista"), str) or not isinstance(regra.get("genero"), str):
            continue
        if chave_do_artista(regra["artista"]):
            regras[chave_do_artista(regra["artista"])] = (regra["genero"], regra.get("subgenero") or None)
    return regras


def ler_regras(caminho=ARQUIVO_DAS_REGRAS):
    try:
        with open(caminho, encoding="utf-8") as arquivo:
            return regras_do_texto(arquivo.read())
    except (OSError, ValueError):
        return {}


# --- Beatport: conta, campos guardados e o módulo do cliente -----------------------------

PREFIXO_DAS_LINHAS = "soulcrate-beatport: "
PREFIXO_DOS_GENEROS = "soulcrate-genero: "
PREFIXO_DAS_MUDANCAS = "soulcrate-mudanca: "
SEM_VALOR = "-"  # o subgênero vazio na linha de comando
PASSO_DO_ANDAMENTO = 50  # faixa que não muda e não consulta o Beatport só aparece de tantas em tantas
DIAS_ATE_CONSULTAR_DE_NOVO = 30  # `nao-encontrada` não se repete antes disso


def conta_conectada(ambiente=None):
    """True quando o usuário e a senha do Beatport estão preenchidos no ambiente (o `.env` do app)."""
    ambiente = os.environ if ambiente is None else ambiente
    return bool((ambiente.get("BEATPORT_USERNAME") or "").strip() and (ambiente.get("BEATPORT_PASSWORD") or "").strip())


def _modulo_do_cliente():
    """Carrega o beatport_cliente.py ao lado deste arquivo.

    Pelo caminho, e não por `import beatport`: os plugins do pluginpath vivem no pacote `beetsplug`,
    onde o beets já tem o seu `beetsplug.beatport`, e o nome colidiria.
    """
    nome = "soulcrate_beatport_cliente"
    if nome not in sys.modules:
        caminho = os.path.join(os.path.dirname(os.path.abspath(__file__)), "beatport_cliente.py")
        spec = importlib.util.spec_from_file_location(nome, caminho)
        modulo = importlib.util.module_from_spec(spec)
        sys.modules[nome] = modulo
        spec.loader.exec_module(modulo)
    return sys.modules[nome]


def beatport_do_item(item):
    """(gênero, sub-gênero) guardados na faixa, ou None quando o Beatport não a achou."""
    genero = item.get("beatport_genero")
    if not genero:
        return None
    return genero, item.get("beatport_subgenero") or None


def deve_consultar(item, hoje):
    """Falta consultar o Beatport: nunca consultada, ou `nao-encontrada` há 30 dias ou mais."""
    situacao = item.get("beatport_situacao")
    if not situacao:
        return True
    if situacao != "nao-encontrada":
        return False
    try:
        return (hoje - datetime.date.fromisoformat(str(item.get("beatport_em")))).days >= DIAS_ATE_CONSULTAR_DE_NOVO
    except ValueError:
        return True


def _linha(texto, prefixo=PREFIXO_DAS_LINHAS):
    """Uma linha para o app ler. Nunca leva usuário, senha, token, client ID nem cookie."""
    linha = prefixo + texto
    try:
        print(linha, flush=True)
    except UnicodeEncodeError:  # contêiner com locale ASCII
        print(linha.encode("ascii", "replace").decode("ascii"), flush=True)


class PastasPlugin(BeetsPlugin):
    def __init__(self):
        super().__init__()
        self.config.add({"apelidos": {}})
        self._apelidos = montar_apelidos(self.config["apelidos"].get(dict))
        self._taxonomia = TAXONOMIA_PADRAO
        # lido uma vez por comando: cada `beet` (do app ou do Soulbeet) é um processo novo
        opcoes = ler_opcoes(ARQUIVO_DA_ORGANIZACAO)
        self._por_artista = "1" if opcoes.organizacao == "genero-artista" else "0"
        self._subgenero_no_disco = opcoes.subgenero_no_disco
        self._regras = ler_regras(ARQUIVO_DAS_REGRAS)
        self._conta = conta_conectada()
        self._cliente = None
        self._hoje = datetime.date.today
        self.template_fields["genero_pasta"] = self._genero
        self.template_fields["subgenero_pasta"] = self._subgenero
        self.template_fields["artista_pasta"] = self._artista
        self.template_fields["albumartista_pasta"] = self._albumartista
        self.template_fields["organizar_por_artista"] = lambda _item: self._por_artista
        # Os estágios rodam na ordem de `plugins:`: o config.yaml põe `pastas` depois do `lastgenre`,
        # para a classificação ver o gênero que ele preencheu.
        self.import_stages = [self._estagio_de_importacao]

    # ------------------------------------------------------------ campos de caminho

    def _generos_da_tag(self, item):
        # beets >= 2.11 guarda a lista em "genres"; "genre" é o campo antigo (texto).
        return item.get("genres") or item.get("genre")

    def _resolver(self, item):
        """A classificação da faixa pelas fontes de agora. Sem conta, a resposta guardada do Beatport não vale."""
        if self._taxonomia.vazia:
            # sem a lista não há como traduzir: fica o que já estava decidido, em vez de tudo ir para _Sem Genero
            subgenero = item.get("subgenero_resolvido")
            return Classificacao(
                item.get("genero_resolvido") or SEM_GENERO,
                subgenero if subgenero and subgenero != SEM_SUBGENERO_ANTIGO else None,
                item.get("origem_resolvida") or ORIGEM_NENHUMA,
            )
        genero_manual = item.get("genero_manual")
        return classificar(
            self._generos_da_tag(item),
            beatport=beatport_do_item(item) if self._conta else None,
            manual=(genero_manual, item.get("subgenero_manual") or None) if genero_manual else None,
            do_artista=self._regras.get(chave_do_artista(self._artista(item))),
            exata=item.get("beatport_situacao") == "exata",
            apelidos=self._apelidos,
            taxonomia=self._taxonomia,
        )

    def _genero(self, item):
        return self._resolver(item).genero

    def _subgenero(self, item):
        return (self._resolver(item).subgenero or "") if self._subgenero_no_disco else ""

    def _artista(self, item):
        return primeiro_artista(item.get("artists"), item.get("artist"))

    def _albumartista(self, item):
        return primeiro_artista(item.get("albumartists"), item.get("albumartist") or item.get("artist"))

    # ------------------------------------------------------------ classificação

    def _obter_cliente(self):
        if self._cliente is None:
            modulo = _modulo_do_cliente()
            usuario = os.environ.get("BEATPORT_USERNAME", "").strip()
            self._cliente = modulo.ClienteBeatport(usuario, os.environ.get("BEATPORT_PASSWORD", ""))
        return self._cliente

    def _consultar(self, item):
        """Pergunta ao Beatport (se há conta, a faixa precisa e não há freio) e guarda a resposta no banco."""
        if not self._conta or not deve_consultar(item, self._hoje()):
            return
        cliente = self._obter_cliente()
        if getattr(cliente, "freio", None):
            return
        artista = primeiro_artista(item.get("artists"), item.get("artist"))
        artistas = [*_como_lista(item.get("artists")), *_como_lista(item.get("artist"))]
        try:
            resultado = cliente.buscar(artista, item.get("title") or "", artistas)
        except Exception as erro:  # nunca impede a importação; só o código, sem dados da conta
            self._log.warning("beatport: sem resposta ({}); vale a regra local", getattr(erro, "codigo", type(erro).__name__))
            return
        item["beatport_id"] = resultado.id or ""
        item["beatport_genero"] = resultado.genero or ""
        item["beatport_subgenero"] = resultado.subgenero or ""
        item["beatport_situacao"] = resultado.situacao
        item["beatport_em"] = self._hoje().isoformat()

    def _classificar(self, item, consultar=True):
        """Guarda no banco a classificação de agora, sem tocar na tag. Devolve (Classificacao, se mudou)."""
        consultada_em = item.get("beatport_em")
        if consultar:
            self._consultar(item)
        c = self._resolver(item)
        novos = {"genero_resolvido": c.genero, "subgenero_resolvido": c.subgenero or "", "origem_resolvida": c.origem}
        mudou = any(item.get(campo) != valor for campo, valor in novos.items())
        for campo, valor in novos.items():
            item[campo] = valor
        if mudou or consultada_em != item.get("beatport_em"):
            item.store()
        return c, mudou

    def _estagio_de_importacao(self, session, task):
        if self._taxonomia.vazia:
            self._log.warning("a lista de gêneros não existe ou está ilegível: as faixas ficam sem classificação")
            return
        for item in task.imported_items():
            try:
                self._classificar(item)
            except Exception as erro:
                self._log.warning("subgênero: não classificou uma faixa ({})", type(erro).__name__)

    # ------------------------------------------------------------ subcomandos

    def commands(self):
        comandos = (
            ("beatport-testar", "testa a conta do Beatport: login e uma busca", self._testar),
            ("beatport-classificar", "recalcula gênero e subgênero, consultando o Beatport no que falta", self._classificar_biblioteca),
            ("genero-recalcular", "recalcula gênero e subgênero de todas as faixas, sem rede", self._recalcular),
            ("genero-escolher", "grava a escolha do DJ: GENERO SUBGENERO|- ID...", self._escolher),
            ("genero-desfazer", "apaga a escolha do DJ: ID...", self._desfazer),
            ("genero-revisar", "mostra que arquivos o move mudaria de lugar, sem mover", self._revisar),
        )
        lista = []
        for nome, ajuda, funcao in comandos:
            comando = ui.Subcommand(nome, help=ajuda)
            comando.func = funcao
            lista.append(comando)
        return lista

    def _testar(self, lib, opts, args):
        if not self._conta:
            _linha("sem-conta")
            return
        modulo = _modulo_do_cliente()
        try:
            self._obter_cliente().testar()
            codigo = "ok"
        except Exception as erro:
            codigo = getattr(erro, "codigo", None)
            if codigo not in modulo.CODIGOS:
                codigo = modulo.FLUXO_MUDOU
        _linha(codigo)

    def _exigir_lista(self):
        if self._taxonomia.vazia:
            raise ui.UserError("a lista de gêneros (beatport-generos.json) não existe ou está ilegível")

    def _classificar_biblioteca(self, lib, opts, args):
        """Todas as faixas, das fontes de agora. Interromper e rodar de novo não repete consulta já respondida."""
        self._exigir_lista()
        itens = list(lib.items())
        consulta = [self._conta and deve_consultar(item, self._hoje()) for item in itens]
        # primeiro as que não dependem da rede: o que já se sabe fica certo na hora
        fila = [i for i, c in zip(itens, consulta) if not c] + [i for i, c in zip(itens, consulta) if c]
        primeira_consulta = len(itens) - sum(consulta)
        _linha("total=%d conta=%d" % (len(fila), 1 if self._conta else 0))
        origens = {}
        mudaram = sem_subgenero = 0
        for n, item in enumerate(fila, 1):
            c, mudou = self._classificar(item)
            origens[c.origem] = origens.get(c.origem, 0) + 1
            mudaram += 1 if mudou else 0
            sem_subgenero += 0 if c.subgenero else 1
            if mudou or n > primeira_consulta or n % PASSO_DO_ANDAMENTO == 0 or n == len(fila):
                _linha("%d/%d %s / %s" % (n, len(fila), c.genero, c.subgenero or SEM_VALOR))
        beatport = origens.get(ORIGEM_BEATPORT_EXATA, 0) + origens.get(ORIGEM_BEATPORT_APROXIMADA, 0)
        dj = origens.get(ORIGEM_DJ, 0) + origens.get(ORIGEM_ARTISTA, 0)
        freio = 1 if getattr(self._cliente, "freio", None) else 0
        _linha(
            "fim classificadas=%d mudaram=%d dj=%d beatport=%d tag=%d sem-genero=%d sem-subgenero=%d freio=%d"
            % (len(fila), mudaram, dj, beatport, origens.get(ORIGEM_TAG, 0), origens.get(ORIGEM_NENHUMA, 0), sem_subgenero, freio)
        )

    def _recalcular(self, lib, opts, args):
        self._exigir_lista()
        mudaram = sum(1 for item in lib.items() if self._classificar(item, consultar=False)[1])
        _linha("ok=%d" % mudaram, PREFIXO_DOS_GENEROS)

    def _itens_dos_ids(self, lib, ids):
        """As faixas dos ids; os que não existem mais são pulados."""
        if not ids or not all(re.fullmatch(r"[0-9]{1,18}", i) for i in ids):
            raise ui.UserError("informe os ids das faixas")
        return [item for item in (lib.get_item(int(i)) for i in ids) if item is not None]

    def _escolher(self, lib, opts, args):
        self._exigir_lista()
        if len(args) < 3:
            raise ui.UserError("uso: genero-escolher GENERO SUBGENERO|- ID...")
        genero, subgenero = args[0], None if args[1] == SEM_VALOR else args[1]
        escolha = self._taxonomia.escolha(genero, subgenero)
        if escolha is None:
            raise ui.UserError("esse gênero ou subgênero não é da lista")
        self._gravar_escolha(self._itens_dos_ids(lib, args[2:]), *escolha)

    def _desfazer(self, lib, opts, args):
        self._exigir_lista()
        self._gravar_escolha(self._itens_dos_ids(lib, args), None, None)

    def _gravar_escolha(self, itens, genero, subgenero):
        for item in itens:
            item["genero_manual"] = genero or ""
            item["subgenero_manual"] = subgenero or ""
            item.store()
            self._classificar(item, consultar=False)
        _linha("ok=%d" % len(itens), PREFIXO_DOS_GENEROS)

    def _revisar(self, lib, opts, args):
        """O que o `beet move` mudaria, uma linha JSON por arquivo; a linha `fim` diz que a saída veio inteira."""
        total = 0
        for item in lib.items():
            destino = item.destination()
            if destino == item.path:
                continue
            total += 1
            mudanca = {"id": item.id, "para": self._relativo(lib, destino)}
            _linha(json.dumps(mudanca), PREFIXO_DAS_MUDANCAS)
        _linha("fim=%d" % total, PREFIXO_DAS_MUDANCAS)

    def _relativo(self, lib, caminho):
        return os.path.relpath(os.fsdecode(caminho), os.fsdecode(lib.directory)).replace(os.sep, "/")
