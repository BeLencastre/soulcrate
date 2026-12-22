"""Testes das regras do plugin pastas (soulbeet/beets-plugins/pastas.py).

Rodam sem o contêiner: o beets só existe dentro da imagem do Soulbeet, então um
`beets.plugins` falso basta para importar o módulo e testar as funções puras.

    python -m unittest discover -s tests/soulbeet -v
"""

import contextlib
import io
import json
import os
import pathlib
import re
import tempfile
import unittest
from unittest import mock

import _beets_falso

RAIZ = pathlib.Path(__file__).resolve().parents[2]
pastas = _beets_falso.carregar_pastas()


class TraducaoDaTag(unittest.TestCase):
    """O texto da tag vira um gênero e um subgênero da lista fechada (ADR 0008)."""

    def assertTag(self, generos, genero, subgenero=None, apelidos=None):
        r = pastas.classificar(generos, apelidos=apelidos)
        origem = "nenhuma" if genero == pastas.SEM_GENERO else "tag"
        self.assertEqual(r, (genero, subgenero, origem), repr(generos))

    def test_tabela_de_traducao_do_adr(self):
        for texto, genero, subgenero in [
            ("Hardcore", "Hard Dance", "Hardcore"),
            ("Gabber", "Hard Dance", "Hardcore"),
            ("Hardstyle", "Hard Dance", "Hardstyle"),
            ("Neo Rave", "Hard Dance", "Neo Rave"),
            ("Frenchcore", "Hard Dance", "Frenchcore"),
            ("Hard House", "Hard Dance", "Hard House"),
            ("Schranz", "Hard Techno", "Schranz"),
            ("Industrial Techno", "Hard Techno", "Industrial"),
            ("Acid Techno", "Hard Techno", "Acid"),
            ("Techno Bounce", "Techno", "Bounce"),
            ("Hard Bounce", "Techno", "Bounce"),
            ("Bounce", "Techno", "Bounce"),
            ("Bouncy", "Techno", "Bounce"),
            ("Acid House", "House", "Acid"),
            ("Hard Trance", "Trance", "Hard Trance"),
            ("Melodic Techno", "Melodic House & Techno", "Melodic Techno"),
            ("UK Garage", "UK Garage - Bassline", "UK Garage"),
            ("Bassline", "UK Garage - Bassline", "Bassline"),
            ("Nu Disco", "Disco", None),
            ("Electro Dance", "Dance", None),
            ("Electro & Dance", "Dance", None),
            ("MPB", "Brazilian Music", None),
            ("Samba", "Brazilian Music", None),
            ("Forró", "Brazilian Music", None),
            ("Jazz", "Jazz", None),
        ]:
            self.assertTag(texto, genero, subgenero)

    def test_nome_completo_do_beatport_e_reconhecido_antes_de_separar(self):
        self.assertTag("UK Garage / Bassline", "UK Garage - Bassline")
        self.assertTag("Bass / Club", "Bass - Club")
        self.assertTag("Minimal / Deep Tech", "Minimal")
        self.assertTag("Trap / Future Bass", "Trap - Future Bass")
        self.assertTag("Breaks / Breakbeat / UK Bass", "Breakbeat")
        self.assertTag("Electro (Classic / Detroit / Modern)", "Electro")
        # no meio de uma lista, com outro separador ou já partido pelo beets
        self.assertTag("Electronic, UK Garage / Bassline, House", "UK Garage - Bassline")
        for g in [
            "Hard Dance / Hardcore / Neo Rave",
            "Hard Dance _ Hardcore _ Neo Rave",
            "Hard Dance;Hardcore;Neo Rave",
            ["Hard Dance", "Hardcore", "Neo Rave"],
        ]:
            self.assertTag(g, "Hard Dance")

    def test_todo_genero_do_beatport_escrito_na_tag_vai_para_a_pasta_dele(self):
        dados = json.loads(TabelaDaTaxonomia.ARQUIVO.read_text(encoding="utf-8"))
        for entrada in dados["generos"]:
            self.assertTag(entrada["nome"], entrada["pasta"], entrada["qualificador"])
            self.assertEqual(pastas.classificar(entrada["pasta"]).genero, entrada["pasta"])

    def test_generico_e_pulado_em_favor_do_proximo(self):
        self.assertTag("Electronic, Techno", "Techno")
        self.assertTag("Électronique, Techno", "Techno")
        self.assertTag(["Music", "House"], "House")
        self.assertTag("Electronic", pastas.SEM_GENERO)
        self.assertTag("Music", pastas.SEM_GENERO)

    def test_texto_fora_da_lista_nao_cria_pasta(self):
        for g in ["crust punk", "Blues", "Dance Trance", "Электронная музыка", "../../etc", "IDM-Techno-Trance"]:
            self.assertTag(g, pastas.SEM_GENERO)
        self.assertTag("Blues; Techno", "Techno")

    def test_o_primeiro_da_lista_vence(self):
        self.assertTag("Hard Dance - Hardcore", "Hard Dance", "Hardcore")
        self.assertTag("Electro, Techno_House, Dance", "Electro")
        self.assertTag("Hard Techno, Techno", "Hard Techno")
        self.assertTag("Dance _ Pop", "Dance")
        self.assertTag("Hip-Hop/Rap", "Hip-Hop")

    def test_grafias_do_mesmo_genero(self):
        for g in ["Psy-Trance", "Psy Trance", "psytrance", "PSY TRANCE"]:
            self.assertTag(g, "Psy-Trance")
        for g in ["Hip Hop", "hip-hop", "HipHop"]:
            self.assertTag(g, "Hip-Hop")
        for g in ["Drum and Bass", "drum & bass", "DnB", "D&B", "Drum n Bass", "Drum'n'Bass"]:
            self.assertTag(g, "Drum & Bass")
        self.assertTag("Dans", "Dance")
        self.assertTag("HardcoreHardstyleGabberHard Techno", "Hard Dance", "Hardcore")

    def test_qualificador_entre_parenteses(self):
        self.assertTag("Techno (Peak Time / Driving)", "Techno", "Peak Time - Driving")
        self.assertTag("Techno (Peak Time _ Driving)", "Techno", "Peak Time - Driving")
        self.assertTag("Techno (Raw / Deep / Hypnotic)", "Techno", "Raw - Deep - Hypnotic")
        self.assertTag("Trance (Main Floor)", "Trance", "Main Floor")
        self.assertTag("Techno (Peak Time)", "Techno", "Peak Time")
        self.assertTag("Trance (Peak Time / Driving)", "Trance")
        self.assertTag("Techno (Hard)", "Techno")
        # um subgênero mais preciso vale mais que o da família
        self.assertTag("Techno (Peak Time / Driving), Peak Time Techno", "Techno", "Peak Time")

    def test_subgenero_depois_do_genero(self):
        self.assertTag(["techno", "peak time techno"], "Techno", "Peak Time")
        self.assertTag("House / Acid", "House", "Acid")
        self.assertTag("Hard Techno; Industrial", "Hard Techno", "Industrial")
        self.assertTag(["house", "peak time techno"], "House")  # de outro gênero: não vale

    def test_nome_de_subgenero_sozinho_so_quando_diz_o_genero(self):
        self.assertTag("Reggaeton", "Latin", "Reggaeton")
        self.assertTag("Jersey Club", "Bass - Club", "Jersey Club")
        for g in ["Deep", "Acid", "Industrial", "Global"]:
            self.assertTag(g, pastas.SEM_GENERO)

    def test_site_ou_vazio_conta_como_sem_genero(self):
        for g in [None, "", [], ["", "  "], " ; / ", "djsoundtop.com", "https://electronicfresh.com"]:
            self.assertTag(g, pastas.SEM_GENERO)
        self.assertTag("djsoundtop.com; Techno", "Techno")

    def test_apelidos_do_config_continuam_valendo(self):
        apelidos = pastas.montar_apelidos({"Psychedelic": "Psy-Trance", "Bouncy": "Minha Bounce", "Crust Punk": "Crust"})
        self.assertTag("Psychedelic", "Psy-Trance", apelidos=apelidos)
        self.assertTag("bouncy", "Minha Bounce", apelidos=apelidos)
        self.assertTag("crust punk", "Crust", apelidos=apelidos)
        self.assertTag("Crust", "Crust", apelidos=apelidos)  # o nome escolhido também
        self.assertTag("Techno", "Techno", apelidos=apelidos)
        self.assertEqual(pastas.montar_apelidos(None), {})


class PrimeiroArtista(unittest.TestCase):
    def assertArtista(self, artista, esperado, artistas=None):
        self.assertEqual(pastas.primeiro_artista(artistas, artista), esperado, repr((artistas, artista)))

    def test_colaboracao_fica_na_pasta_do_primeiro(self):
        self.assertArtista("KUKO, 9inebro, NEUF", "KUKO")
        self.assertArtista("KUKO; NEUF", "KUKO")
        self.assertArtista("KUKO feat. NEUF", "KUKO")
        self.assertArtista("KUKO ft NEUF", "KUKO")
        self.assertArtista("KUKO featuring NEUF", "KUKO")
        self.assertArtista("KUKO x NEUF", "KUKO")
        self.assertArtista("KUKO vs. NEUF", "KUKO")
        self.assertArtista("KUKO / NEUF", "KUKO")
        self.assertArtista("KUKO (feat. NEUF)", "KUKO")

    def test_nomes_com_e_comercial_barra_ou_x_continuam_inteiros(self):
        self.assertArtista("Above & Beyond", "Above & Beyond")
        self.assertArtista("Chase & Status", "Chase & Status")
        self.assertArtista("AC/DC", "AC/DC")
        self.assertArtista("Malcolm X", "Malcolm X")
        self.assertArtista("Xavier", "Xavier")

    def test_lista_do_musicbrainz_vence_o_texto(self):
        self.assertArtista("Tyler, The Creator & Kali Uchis", "Tyler, The Creator", ["Tyler, The Creator", "Kali Uchis"])
        # lista com um item só: pode ser o texto da tag inteiro (importação "as-is")
        self.assertArtista("KUKO, NEUF", "KUKO", ["KUKO, NEUF"])

    def test_sem_artista(self):
        self.assertArtista(None, "")
        self.assertArtista("", "", [])
        self.assertArtista("KUKO", "KUKO", [])


class Organizacao(unittest.TestCase):
    """A escolha do disco que o app grava em /data/pastas.json (app/src/shared/organizacao.ts)."""

    def test_le_o_que_o_app_grava(self):
        texto = '{\n  "disco": "genero",\n  "rekordbox": "genero-artista"\n}\n'
        self.assertEqual(pastas.organizacao_do_texto(texto), "genero")
        self.assertEqual(pastas.organizacao_do_texto('{"disco": "genero-artista"}'), "genero-artista")

    def test_a_escolha_do_rekordbox_nao_muda_o_disco(self):
        self.assertEqual(pastas.organizacao_do_texto('{"rekordbox": "genero"}'), "genero-artista")
        self.assertEqual(pastas.organizacao_do_texto('{"disco": "genero-artista", "rekordbox": "genero"}'), "genero-artista")

    def test_sem_arquivo_ou_estragado_vale_genero_e_artista(self):
        for texto in [None, "", "{", "[]", "null", '"genero"', '{"disco": "artista"}', '{"disco": 1}']:
            self.assertEqual(pastas.organizacao_do_texto(texto), "genero-artista", repr(texto))

    def test_arquivo_que_nao_existe(self):
        self.assertEqual(pastas.ler_organizacao(str(RAIZ / "nao-existe" / "pastas.json")), "genero-artista")

    def test_le_do_disco(self):
        with tempfile.TemporaryDirectory() as pasta:
            caminho = pathlib.Path(pasta) / "pastas.json"
            caminho.write_text('{"disco": "genero"}', encoding="utf-8")
            self.assertEqual(pastas.ler_organizacao(str(caminho)), "genero")


class Opcoes(unittest.TestCase):
    """O formato novo do pastas.json: {"disco", "rekordbox", "subgenero": {"disco", "rekordbox"}}."""

    def test_formato_novo(self):
        texto = '{"disco": "genero", "rekordbox": "genero-artista", "subgenero": {"disco": true, "rekordbox": false}}'
        self.assertEqual(pastas.opcoes_do_texto(texto), pastas.Opcoes("genero", True))
        self.assertEqual(pastas.organizacao_do_texto(texto), "genero")

    def test_arquivo_antigo_sem_a_chave_nova_deixa_o_subgenero_desligado(self):
        self.assertEqual(pastas.opcoes_do_texto('{"disco": "genero"}'), pastas.Opcoes("genero", False))
        self.assertEqual(pastas.opcoes_do_texto('{"subgenero": {"rekordbox": true}}'), pastas.Opcoes("genero-artista", False))

    def test_chave_invalida_vale_o_padrao(self):
        for texto in [None, "", "{", "[]", '{"subgenero": true}', '{"subgenero": {"disco": "sim"}}', '{"subgenero": {"disco": 1}}', '{"subgenero": null}']:
            self.assertEqual(pastas.opcoes_do_texto(texto), pastas.Opcoes("genero-artista", False), repr(texto))

    def test_le_do_disco_e_tolera_arquivo_ausente(self):
        with tempfile.TemporaryDirectory() as pasta:
            caminho = pathlib.Path(pasta) / "pastas.json"
            caminho.write_text('{"subgenero": {"disco": true}}', encoding="utf-8")
            self.assertEqual(pastas.ler_opcoes(str(caminho)), pastas.Opcoes("genero-artista", True))
            self.assertEqual(pastas.ler_opcoes(str(caminho.with_name("nao-existe.json"))), pastas.Opcoes("genero-artista", False))


class OrdemDasFontes(unittest.TestCase):
    def test_dj_beatport_tag_nenhuma(self):
        fontes = dict(beatport=("Trance (Main Floor)", None), manual=("Hard Techno", "Schranz"), do_artista=("House", None), exata=True)
        self.assertEqual(pastas.classificar("Techno", **fontes), ("Hard Techno", "Schranz", "dj"))
        fontes.pop("manual")
        self.assertEqual(pastas.classificar("Techno", **fontes), ("House", None, "dj-artista"))
        fontes.pop("do_artista")
        self.assertEqual(pastas.classificar("Techno", **fontes), ("Trance", "Main Floor", "beatport-exata"))
        fontes["exata"] = False
        self.assertEqual(pastas.classificar("Techno", **fontes), ("Trance", "Main Floor", "beatport-aproximada"))
        self.assertEqual(pastas.classificar("Techno"), ("Techno", None, "tag"))
        self.assertEqual(pastas.classificar(""), (pastas.SEM_GENERO, None, "nenhuma"))

    def test_escolha_fora_da_lista_e_ignorada(self):
        for manual in [("Inventado", None), ("../x", None), ("Techno", "Neo Rave"), ("Techno", 3), (None, None)]:
            self.assertEqual(pastas.classificar("House", manual=manual).origem, "tag", repr(manual))

    def test_o_dj_pode_escolher_os_acrescimos_e_os_qualificadores(self):
        for escolha in [("Techno", "Bounce"), ("Hard Dance", "Hardcore"), ("Techno", "Peak Time - Driving"), ("Jazz", None)]:
            self.assertEqual(pastas.classificar("", manual=escolha)[:2], escolha)


class Beatport(unittest.TestCase):
    def assertBeatport(self, resposta, genero, subgenero=None, tag=""):
        self.assertEqual(pastas.classificar(tag, resposta, exata=True)[:2], (genero, subgenero), repr(resposta))

    def test_genero_e_subgenero(self):
        self.assertBeatport(("Hard Dance / Hardcore / Neo Rave", "Neo Rave"), "Hard Dance", "Neo Rave", tag="Techno")
        self.assertBeatport(("Techno (Peak Time / Driving)", "Psy-Techno"), "Techno", "Psy-Techno")
        self.assertBeatport(("Techno (Raw / Deep / Hypnotic)", "Deep / Hypnotic"), "Techno", "Deep - Hypnotic")
        self.assertBeatport(("Techno (Raw / Deep / Hypnotic)", None), "Techno", "Raw - Deep - Hypnotic")
        self.assertBeatport(("Trance (Raw / Deep / Hypnotic)", ""), "Trance", "Raw - Deep - Hypnotic")
        self.assertBeatport(("Hard Techno", None), "Hard Techno")
        self.assertBeatport(("psytrance", None), "Psy-Trance")  # a chave ignora a grafia

    def test_bounce_do_beatport_continua_em_minimal(self):
        self.assertBeatport(("Minimal / Deep Tech", "Bounce"), "Minimal", "Bounce", tag="Bounce")

    def test_nome_fora_da_lista_cai_na_tag(self):
        for resposta in [("..", None), ("../../etc", "passwd"), ("Techno\\..\\x", None), ("Inventado", "x"), ("", "Peak Time"), (None, None), (42, "x")]:
            self.assertEqual(pastas.classificar("House", resposta), ("House", None, "tag"), repr(resposta))

    def test_subgenero_fora_do_genero_e_ignorado(self):
        self.assertBeatport(("Techno (Peak Time / Driving)", "../../x"), "Techno", "Peak Time - Driving")
        self.assertBeatport(("Hard Techno", "Peak Time"), "Hard Techno")


class CarregarTaxonomia(unittest.TestCase):
    def test_ausente_ou_ilegivel_fica_vazia(self):
        with tempfile.TemporaryDirectory() as pasta:
            ruim = pathlib.Path(pasta) / "ruim.json"
            ruim.write_text("{ nao e json", encoding="utf-8")
            for caminho in [str(pathlib.Path(pasta) / "nao-existe.json"), str(ruim)]:
                self.assertTrue(pastas.carregar_taxonomia(caminho).vazia)

    def test_entradas_estragadas_sao_ignoradas(self):
        taxonomia = pastas.Taxonomia(
            {
                "generos": [
                    {"nome": "Bom", "pasta": "Bom", "qualificador": None, "subgeneros": ["Ok", "../x", "a:b"], "acrescimos": ["Novo", ".."]},
                    {"nome": "Mau", "pasta": "../fora"},
                    {"pasta": "Sem Nome"},
                    "texto",
                ],
                "aliases": [
                    {"texto": "alias", "genero": "Bom", "subgenero": "Ok"},
                    {"texto": "fora", "genero": "Outro", "subgenero": None},
                    {"texto": "x", "genero": "Bom", "subgenero": ".."},
                    {"texto": "", "genero": "Bom"},
                    None,
                ],
            }
        )
        self.assertEqual(list(taxonomia.generos), ["bom"])
        self.assertEqual(sorted(taxonomia.lista["Bom"].values()), ["Novo", "Ok"])
        self.assertEqual(list(taxonomia.aliases), ["alias"])


class RegrasPorArtista(unittest.TestCase):
    """O arquivo que o app grava em /data/generos-por-artista.json (app/src/shared/generos.ts)."""

    def test_le_o_que_o_app_grava(self):
        texto = json.dumps({"versao": 1, "artistas": [{"artista": "Azyr", "genero": "Hard Techno", "subgenero": "Schranz"}, {"artista": "  KUKO  X ", "genero": "Techno", "subgenero": None}]})
        self.assertEqual(pastas.regras_do_texto(texto), {"azyr": ("Hard Techno", "Schranz"), "kuko x": ("Techno", None)})

    def test_estragado_ou_ausente_nao_tem_regra(self):
        for texto in [None, "", "{", "[]", "null", '{"artistas": 1}', '{"artistas": [1, {"artista": "A"}, {"artista": " ", "genero": "Techno"}]}']:
            self.assertEqual(pastas.regras_do_texto(texto), {}, repr(texto))
        self.assertEqual(pastas.ler_regras(str(RAIZ / "nao-existe.json")), {})


class TabelaDaTaxonomia(unittest.TestCase):
    """O beatport-generos.json inteiro: todo nome que sai dele serve de nome de pasta."""

    ARQUIVO = RAIZ / "soulbeet" / "beets-plugins" / "beatport-generos.json"
    INSEGUROS = re.compile(r'[<>:"?*|\\/\x00-\x1f]')

    @classmethod
    def setUpClass(cls):
        cls.dados = json.loads(cls.ARQUIVO.read_text(encoding="utf-8"))

    def test_tem_leiame_e_os_generos_do_apendice_a(self):
        self.assertTrue(self.dados["_leiame"])
        nomes = {g["nome"] for g in self.dados["generos"]}
        for esperado in [
            "Hard Techno", "Psy-Trance", "Melodic House & Techno", "Minimal / Deep Tech", "Hard Dance / Hardcore / Neo Rave",
            "Techno (Peak Time / Driving)", "Techno (Raw / Deep / Hypnotic)", "Trance (Main Floor)",
            "Trance (Raw / Deep / Hypnotic)", "UK Garage / Bassline", "Drum & Bass", "Hip-Hop",
        ]:
            self.assertIn(esperado, nomes)

    def test_nenhuma_entrada_foi_descartada_ao_carregar(self):
        taxonomia = pastas.TAXONOMIA_PADRAO
        self.assertEqual(len(taxonomia.generos), len(self.dados["generos"]))
        self.assertEqual(len(taxonomia.aliases), len(self.dados["aliases"]))  # nenhum alias aponta para fora da lista
        for entrada in self.dados["generos"]:
            carregada = taxonomia.generos[pastas.chave_do_genero(entrada["nome"])]
            self.assertEqual(len(carregada.subgeneros), len(entrada["subgeneros"]), entrada["nome"])
            for nome in entrada["subgeneros"] + entrada.get("acrescimos", []):
                self.assertIsNotNone(taxonomia.escolha(entrada["pasta"], pastas.nome_de_pasta_seguro(nome)), nome)

    def test_a_lista_e_a_da_tabela_do_adr(self):
        """A tabela do item 2 do ADR 0008 e o JSON não podem andar separados."""
        adr = (RAIZ / "docs" / "adr" / "0008-lista-fechada-de-generos-e-subgeneros.md").read_text(encoding="utf-8")
        tabela = adr[adr.index("| Pasta de gênero |") : adr.index("Continuam valendo os subgêneros de qualificador")]
        do_adr = {}
        for linha in tabela.strip().splitlines()[2:]:
            pasta, subgeneros, acrescimos = [c.strip() for c in linha.strip().strip("|").split("|")]
            nomes = [n.strip() for n in f"{subgeneros},{acrescimos}".split(",") if n.strip()]
            do_adr[re.sub(r" \(acréscimo.*", "", pasta)] = set(nomes)
        qualificadores = {q for q in pastas.TAXONOMIA_PADRAO.qualificadores.values()}
        do_json = {pasta: set(subs.values()) - qualificadores for pasta, subs in pastas.TAXONOMIA_PADRAO.lista.items()}
        self.assertEqual(do_json, do_adr)

    def test_todo_nome_de_pasta_e_seguro(self):
        nomes = []
        for entrada in pastas.TAXONOMIA_PADRAO.generos.values():
            nomes += [entrada.pasta, *entrada.subgeneros.values()]
            if entrada.qualificador:
                nomes.append(entrada.qualificador)
        for pasta, subgenero in pastas.TAXONOMIA_PADRAO.aliases.values():
            nomes += [pasta] + ([subgenero] if subgenero else [])
        self.assertGreater(len(nomes), 150)
        for nome in nomes:
            self.assertIsNone(self.INSEGUROS.search(nome), nome)
            self.assertNotIn("..", nome)
            self.assertEqual(nome, nome.strip(" ."), nome)
            self.assertEqual(pastas.nome_de_pasta_seguro(nome), nome)

    def test_familias_divididas(self):
        com_qualificador = {(g["pasta"], g["qualificador"]) for g in self.dados["generos"] if g["qualificador"]}
        self.assertEqual(
            com_qualificador,
            {("Techno", "Peak Time - Driving"), ("Techno", "Raw - Deep - Hypnotic"), ("Trance", "Main Floor"), ("Trance", "Raw - Deep - Hypnotic")},
        )

    def test_pastas_curtas_do_item_2_do_adr(self):
        pasta = {g["nome"]: g["pasta"] for g in self.dados["generos"]}
        self.assertEqual(pasta["Techno (Peak Time / Driving)"], "Techno")
        self.assertEqual(pasta["Techno (Raw / Deep / Hypnotic)"], "Techno")
        self.assertEqual(pasta["Trance (Main Floor)"], "Trance")
        self.assertEqual(pasta["Trance (Raw / Deep / Hypnotic)"], "Trance")
        self.assertEqual(pasta["Hard Dance / Hardcore / Neo Rave"], "Hard Dance")
        self.assertEqual(pasta["Minimal / Deep Tech"], "Minimal")
        self.assertEqual(pasta["Hard Techno"], "Hard Techno")
        self.assertEqual(pasta["Bass / Club"], "Bass - Club")

    def test_cada_subgenero_do_beatport_vira_um_nome_seguro(self):
        for entrada in self.dados["generos"]:
            for sub in entrada["subgeneros"]:
                r = pastas.classificar("", (entrada["nome"], sub))
                self.assertEqual(r[:2], (entrada["pasta"], pastas.nome_de_pasta_seguro(sub)), sub)


class CamposDoPlugin(unittest.TestCase):
    """O plugin montado com o beets falso: os campos de template e o estágio de importação."""

    def montar(self, opcoes=None, ambiente=None, regras=None):
        with tempfile.TemporaryDirectory() as pasta:
            caminho = pathlib.Path(pasta) / "pastas.json"
            if opcoes is not None:
                caminho.write_text(json.dumps(opcoes), encoding="utf-8")
            das_regras = pathlib.Path(pasta) / "regras.json"
            if regras is not None:
                das_regras.write_text(json.dumps({"versao": 1, "artistas": regras}), encoding="utf-8")
            with mock.patch.object(pastas, "ARQUIVO_DA_ORGANIZACAO", str(caminho)), mock.patch.object(
                pastas, "ARQUIVO_DAS_REGRAS", str(das_regras)
            ), mock.patch.dict("os.environ", ambiente or {}, clear=True):
                return pastas.PastasPlugin()

    def item(self, **campos):
        return _beets_falso.ItemFalso(**campos)

    def test_subgenero_desligado(self):
        campos = self.montar().template_fields
        item = self.item(genres=["Techno (Peak Time / Driving)"], artist="KUKO, NEUF")
        self.assertEqual(campos["genero_pasta"](item), "Techno")
        self.assertEqual(campos["subgenero_pasta"](item), "")
        self.assertEqual(campos["artista_pasta"](item), "KUKO")
        self.assertEqual(campos["organizar_por_artista"](item), "1")

    def test_ligar_o_subgenero_nao_muda_o_genero(self):
        desligado = self.montar().template_fields
        ligado = self.montar({"subgenero": {"disco": True}}).template_fields
        for tag in ["Schranz", "Peak Time Techno", "Gabber", "Bouncy", "Electronic", "Melodic Techno"]:
            self.assertEqual(desligado["genero_pasta"](self.item(genres=tag)), ligado["genero_pasta"](self.item(genres=tag)))
        self.assertEqual(ligado["subgenero_pasta"](self.item(genres="Schranz")), "Schranz")

    def test_sem_subgenero_conhecido_fica_direto_no_genero(self):
        campos = self.montar({"disco": "genero", "subgenero": {"disco": True}}).template_fields
        self.assertEqual(campos["organizar_por_artista"](self.item()), "0")
        # nem o valor antigo do banco traz a pasta _Sem Subgenero de volta
        self.assertEqual(campos["subgenero_pasta"](self.item(genres="Techno", subgenero_resolvido="_Sem Subgenero")), "")
        self.assertEqual(campos["subgenero_pasta"](self.item()), "")

    def test_escolha_do_dj_e_regra_do_artista(self):
        plugin = self.montar({"subgenero": {"disco": True}}, regras=[{"artista": "azyr", "genero": "Hard Techno", "subgenero": "Schranz"}])
        campos = plugin.template_fields
        do_artista = self.item(genres="Pop", artist="AZYR feat. Kuko")
        self.assertEqual((campos["genero_pasta"](do_artista), campos["subgenero_pasta"](do_artista)), ("Hard Techno", "Schranz"))
        da_faixa = self.item(genres="Pop", artist="Azyr", genero_manual="House", subgenero_manual="")
        self.assertEqual((campos["genero_pasta"](da_faixa), campos["subgenero_pasta"](da_faixa)), ("House", ""))
        # a regra vale para o que for importado
        plugin.import_stages[0](None, _beets_falso.TarefaFalsa([do_artista]))
        self.assertEqual(do_artista["origem_resolvida"], "dj-artista")

    def test_lista_ilegivel_nao_reclassifica_nada(self):
        plugin = self.montar({"subgenero": {"disco": True}})
        plugin._taxonomia = pastas.Taxonomia()
        item = self.item(genres="Pop", genero_resolvido="Techno", subgenero_resolvido="Raw", origem_resolvida="dj")
        self.assertEqual(plugin.template_fields["genero_pasta"](item), "Techno")
        self.assertEqual(plugin.template_fields["subgenero_pasta"](item), "Raw")
        plugin.import_stages[0](None, _beets_falso.TarefaFalsa([item]))
        self.assertEqual(item.gravacoes, 0)
        self.assertIn("ilegível", plugin._log.avisos[0])

    def test_conta_conectada_usa_o_beatport_guardado(self):
        conta = {"BEATPORT_USERNAME": "usuario-de-teste", "BEATPORT_PASSWORD": "senha-de-teste"}
        item = self.item(genres="Techno", beatport_genero="Hard Dance / Hardcore / Neo Rave", beatport_subgenero="Neo Rave")
        self.assertEqual(self.montar(ambiente=conta).template_fields["genero_pasta"](item), "Hard Dance")
        # sem conta, o que está guardado não vale
        self.assertEqual(self.montar().template_fields["genero_pasta"](item), "Techno")
        # a conta precisa dos dois
        self.assertFalse(pastas.conta_conectada({"BEATPORT_USERNAME": "u", "BEATPORT_PASSWORD": ""}))
        self.assertFalse(pastas.conta_conectada({"BEATPORT_USERNAME": " ", "BEATPORT_PASSWORD": "s"}))
        self.assertTrue(pastas.conta_conectada({"BEATPORT_USERNAME": "u", "BEATPORT_PASSWORD": "s"}))

    def test_estagio_grava_o_subgenero_no_banco_sem_conta(self):
        plugin = self.montar()
        item = self.item(genres=["Techno (Raw / Deep / Hypnotic)"], artist="A", title="T")
        plugin.import_stages[0](None, _beets_falso.TarefaFalsa([item]))
        self.assertEqual(item["genero_resolvido"], "Techno")
        self.assertEqual(item["subgenero_resolvido"], "Raw - Deep - Hypnotic")
        self.assertEqual(item["origem_resolvida"], "tag")
        self.assertEqual(item.gravacoes, 1)
        self.assertFalse([c for c in item if c.startswith("beatport_")])  # sem conta, nada do Beatport

    def test_config_roda_o_pastas_depois_do_lastgenre(self):
        texto = (RAIZ / "soulbeet" / "config" / "config.yaml").read_text(encoding="utf-8")
        plugins = re.search(r"^plugins:\n((?:  .*\n)+)", texto, re.M).group(1)
        nomes = [linha.split()[1] for linha in plugins.splitlines() if linha.startswith("  - ")]
        self.assertLess(nomes.index("lastgenre"), nomes.index("pastas"))

    def test_paths_do_config_usam_o_subgenero(self):
        texto = (RAIZ / "soulbeet" / "config" / "config.yaml").read_text(encoding="utf-8")
        self.assertEqual(texto.count("'$genero_pasta/%if{$subgenero_pasta,$subgenero_pasta/}"), 3)


class ComandosDoDj(unittest.TestCase):
    """genero-escolher, genero-desfazer, genero-recalcular e genero-revisar, com o beets falso."""

    montar = CamposDoPlugin.montar

    def executar(self, nome, itens, *args, plugin=None):
        comando = {c.name: c for c in (plugin or self.montar()).commands()}[nome]
        saida = io.StringIO()
        with contextlib.redirect_stdout(saida):
            comando.func(_beets_falso.BibliotecaFalsa(itens), None, list(args))
        return saida.getvalue().splitlines()

    def faixa(self, id_, **campos):
        return _beets_falso.ItemFalso(**{"id": id_, "genres": "Pop", "artist": "Azyr", **campos})

    def test_escolher_grava_no_banco_e_nao_na_tag(self):
        itens = [self.faixa(1), self.faixa(2), self.faixa(3)]
        self.assertEqual(self.executar("genero-escolher", itens, "Techno", "Bounce", "1", "3", "99"), ["soulcrate-genero: ok=2"])
        self.assertEqual([i.get("origem_resolvida") for i in itens], ["dj", None, "dj"])
        self.assertEqual((itens[0]["genero_resolvido"], itens[0]["subgenero_resolvido"]), ("Techno", "Bounce"))
        self.assertEqual(itens[0]["genres"], "Pop")

    def test_escolher_so_o_genero_troca_a_escolha_anterior(self):
        item = self.faixa(1, genero_manual="Techno", subgenero_manual="Bounce")
        self.executar("genero-escolher", [item], "House", "-", "1")
        self.assertEqual((item["genero_manual"], item["subgenero_manual"], item["subgenero_resolvido"]), ("House", "", ""))

    def test_desfazer_volta_para_a_automatica(self):
        item = self.faixa(1, genero_manual="Techno", subgenero_manual="Bounce")
        self.assertEqual(self.executar("genero-desfazer", [item], "1"), ["soulcrate-genero: ok=1"])
        self.assertEqual((item["genero_resolvido"], item["origem_resolvida"]), ("Pop", "tag"))

    def test_recusa_texto_livre_e_ids_estranhos(self):
        item = self.faixa(1)
        for args in [("Inventado", "-", "1"), ("Techno", "Neo Rave", "1"), ("Techno", "-"), ("Techno", "-", "1 or 1"), ("Techno", "-", "artist:A")]:
            with self.assertRaises(_beets_falso.UserError, msg=repr(args)):
                self.executar("genero-escolher", [item], *args)
        with self.assertRaises(_beets_falso.UserError):
            self.executar("genero-desfazer", [item])
        self.assertEqual(item.gravacoes, 0)

    def test_recalcular_so_grava_o_que_mudou(self):
        itens = [self.faixa(1), self.faixa(2, genero_resolvido="Pop", subgenero_resolvido="", origem_resolvida="tag")]
        self.assertEqual(self.executar("genero-recalcular", itens), ["soulcrate-genero: ok=1"])
        self.assertEqual([i.gravacoes for i in itens], [1, 0])

    def test_sem_a_lista_os_comandos_param(self):
        plugin = self.montar()
        plugin._taxonomia = pastas.Taxonomia()
        for nome in ["beatport-classificar", "genero-recalcular", "genero-escolher", "genero-desfazer"]:
            with self.assertRaises(_beets_falso.UserError):
                self.executar(nome, [self.faixa(1)], "Techno", "-", "1", plugin=plugin)

    def test_revisar_diz_so_o_que_mudaria_de_lugar(self):
        raiz = os.path.abspath(os.sep) + "music"
        lib = _beets_falso.BibliotecaFalsa([])
        caminho = lambda *p: os.fsencode(os.path.join(raiz, *p))
        itens = [
            self.faixa(1, path=caminho("Pop", "Á.mp3"), destino=caminho("Techno", "Á.mp3")),
            self.faixa(2, path=caminho("Pop", "B.mp3"), destino=caminho("Pop", "B.mp3")),
        ]
        with mock.patch.object(type(lib), "directory", os.fsencode(raiz)):
            linhas = self.executar("genero-revisar", itens)
        self.assertEqual(json.loads(linhas[0].removeprefix("soulcrate-mudanca: ")), {"id": 1, "para": "Techno/Á.mp3"})
        self.assertEqual(linhas[1:], ["soulcrate-mudanca: fim=1"])
        self.assertEqual([i.gravacoes for i in itens], [0, 0])


if __name__ == "__main__":
    unittest.main()
