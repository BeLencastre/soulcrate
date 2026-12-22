import { randomUUID } from "node:crypto";
import { join, resolve, isAbsolute, basename, extname, sep, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, rmSync, appendFileSync, writeFileSync, statSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { styleText } from "node:util";
const PALAVRAS_VAZIAS = /* @__PURE__ */ new Set(["feat", "ft", "featuring", "and", "the", "vs", "x", "e"]);
const EXTENSOES_DE_AUDIO = /* @__PURE__ */ new Set([
  "flac",
  "mp3",
  "wav",
  "aif",
  "aiff",
  "m4a",
  "aac",
  "ogg",
  "opus",
  "wma",
  "alac",
  "ape",
  "wv"
]);
const SEM_DECOMPOSICAO = {
  ø: "o",
  æ: "ae",
  ß: "ss",
  ł: "l",
  đ: "d",
  þ: "th",
  œ: "oe",
  ı: "i"
};
const ESPACO = "[\\t\\n\\v\\f\\r\\x85\\p{Z}]";
const PALAVRA = "[\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}]";
const INICIO_DE_PALAVRA = `(?<!${PALAVRA})`;
const FIM_DE_PALAVRA = `(?!${PALAVRA})`;
const APARAR = new RegExp(`^${ESPACO}+|${ESPACO}+$`, "gu");
const ESPACOS = new RegExp(`${ESPACO}+`, "gu");
function aparar(s) {
  return s.replace(APARAR, "");
}
function juntarEspacos(s) {
  return s.replace(ESPACOS, " ");
}
function arredondar(n) {
  const abaixo = Math.floor(n);
  const resto = n - abaixo;
  if (resto > 0.5) return abaixo + 1;
  if (resto < 0.5) return abaixo;
  return abaixo % 2 === 0 ? abaixo : abaixo + 1;
}
const colador = new Intl.Collator(void 0, { sensitivity: "accent" });
function compararTexto(a, b) {
  return colador.compare(a, b);
}
const EQUIVALENTES = {
  ß: "ss",
  "ẞ": "SS",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  þ: "th",
  Þ: "TH",
  ﬁ: "fi",
  ﬂ: "fl",
  Ĳ: "IJ",
  K: "K"
};
const RE_EQUIVALENTES = /[ßẞæÆœŒþÞﬁﬂĲK]/g;
function semRepetidas(lista2) {
  const vistas = /* @__PURE__ */ new Set();
  return lista2.filter((s) => {
    const chave = s.normalize("NFC").replace(RE_EQUIVALENTES, (c) => EQUIVALENTES[c] ?? c);
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
}
function nomeDoArquivo(caminho) {
  return caminho.split(/[\\/]/).at(-1) ?? "";
}
function extensao(caminho) {
  const nome = nomeDoArquivo(caminho);
  const i = nome.lastIndexOf(".");
  if (i < 0 || i >= nome.length - 1) return "";
  return nome.slice(i + 1).toLowerCase();
}
function semExtensao(nome) {
  const i = nome.lastIndexOf(".");
  return i <= 0 ? nome : nome.slice(0, i);
}
function ehAudio(ext) {
  return EXTENSOES_DE_AUDIO.has(ext);
}
const normalizados = /* @__PURE__ */ new Map();
function normalizarSemCache(s) {
  const texto2 = s.replace(/[^İ]+/g, (trecho) => trecho.toLowerCase()).replace(/[øæßłđþœı]/g, (c) => SEM_DECOMPOSICAO[c] ?? c).normalize("NFD").replace(new RegExp("\\p{Mn}", "gu"), "").replace(/[’']/g, "").replace(/[^a-z0-9]+/gi, " ");
  return aparar(texto2);
}
function normalizar(s) {
  if (!s) return "";
  const guardado = normalizados.get(s);
  if (guardado !== void 0) return guardado;
  if (normalizados.size > 2e5) normalizados.clear();
  const r = normalizarSemCache(s);
  normalizados.set(s, r);
  return r;
}
function palavras(s) {
  return normalizar(s).split(" ").filter((p) => p !== "" && !PALAVRAS_VAZIAS.has(p));
}
function temTodas(preciso, textoNormalizado) {
  const texto2 = ` ${textoNormalizado} `;
  return preciso.every((p) => texto2.includes(` ${p} `));
}
function temAlguma(preciso, textoNormalizado) {
  const texto2 = ` ${textoNormalizado} `;
  return preciso.some((p) => texto2.includes(` ${p} `));
}
const PALAVRAS_DE_VERSAO = [
  "remix",
  "edit",
  "rework",
  "bootleg",
  "dub",
  "vip",
  "live",
  "acapella",
  "acappella",
  "instrumental",
  "radio",
  "karaoke",
  "mashup",
  "cover",
  "reprise",
  "remake",
  "flip",
  "sped",
  "slowed",
  "nightcore",
  "8d"
];
const DURACAO_NO_FIM = `${ESPACO}*[\\[\\(]?${INICIO_DE_PALAVRA}([0-9]{1,2}):([0-9]{2})${FIM_DE_PALAVRA}[\\]\\)]?${ESPACO}*$`;
const RE_DURACAO = new RegExp(DURACAO_NO_FIM, "u");
const RE_TRACO = new RegExp(`${ESPACO}+[–—]${ESPACO}+`, "gu");
const RE_NUMERACAO = new RegExp(`^${ESPACO}*(\\p{Nd}{1,4}${ESPACO}*[.)\\-:]${ESPACO}+|[\\-*•]${ESPACO}+)`, "u");
function limparLinha(linha) {
  const s = juntarEspacos(linha.replace(/\t/g, " ").replace(RE_TRACO, " - "));
  return aparar(s.replace(RE_NUMERACAO, "").replace(RE_DURACAO, ""));
}
function duracaoDaLinha(linha) {
  const m = RE_DURACAO.exec(linha.replace(/\t/g, " "));
  if (!m || Number(m[2]) > 59) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}
const RE_FORA_DA_BUSCA = new RegExp(`(?!${PALAVRA}|${ESPACO})[\\s\\S]`, "gu");
function limparBusca(q) {
  return aparar(juntarEspacos(q.replace(RE_FORA_DA_BUSCA, " ")));
}
function buscaValida(q) {
  return q.split(new RegExp(`${ESPACO}+`, "u")).some((termo) => termo.length > 1 && !termo.startsWith("-"));
}
const RE_PARENTESES = /[([]([^)\]]*)[)\]]/g;
const SEPARADOR_DE_ARTISTAS = new RegExp(`${ESPACO}+(?:feat\\.?|ft\\.?|featuring|&|x|vs\\.?|and)${ESPACO}+|,`, "iu");
const RE_NAO_LETRA = /[^\p{L}]/gu;
const RE_FORA_DO_ASCII = /[^\x00-\x7F\u0130\u212A]/;
function entreParenteses(s) {
  return [...s.matchAll(RE_PARENTESES)].map((m) => m[1] ?? "");
}
function semParenteses(s) {
  return s.replace(RE_PARENTESES, " ");
}
function interpretarLinha(linha) {
  let artistaBruto = "";
  let titulo = linha;
  const i = linha.indexOf(" - ");
  if (i > 0) {
    artistaBruto = linha.slice(0, i);
    titulo = linha.slice(i + 3);
  }
  const mix = entreParenteses(titulo).join(" ");
  const base = aparar(semParenteses(titulo));
  const artista = aparar(semParenteses(artistaBruto).split(SEPARADOR_DE_ARTISTAS)[0] ?? "");
  const mixNormalizado = normalizar(mix);
  const original = mixNormalizado === "" || mixNormalizado === "original mix" || mixNormalizado === "original";
  const tokensMix = original ? [] : palavras(mix).filter((p) => p !== "mix");
  const tokensArtista = palavras(artista);
  let tokensBase = palavras(base);
  if (tokensBase.length === 0) {
    const n = normalizar(base);
    if (n) tokensBase = n.split(" ");
  }
  const todas = semRepetidas([...palavras(linha), ...tokensBase]);
  const remixer = tokensArtista.length > 0 && tokensMix.length > 0 && temTodas(tokensArtista, tokensMix.join(" "));
  const artistaBusca = limparBusca(artista);
  const baseBusca = limparBusca(base);
  const mixBusca = limparBusca(mix);
  const candidatas = remixer ? [`${baseBusca} ${mixBusca}`] : [[artistaBusca, baseBusca, ...original ? [] : [mixBusca]].join(" "), `${artistaBusca} ${baseBusca}`];
  if (RE_FORA_DO_ASCII.test(`${artista} ${base}`)) candidatas.push(normalizar(`${artista} ${base}`));
  const arrumar = (q) => aparar(juntarEspacos(q));
  const buscas = semRepetidas(candidatas.map(arrumar).filter((q) => q !== ""));
  let buscasFinais = [];
  if (!original && !remixer) {
    buscasFinais = [arrumar(`${baseBusca} ${mixBusca}`)];
  } else if (!remixer && artistaBusca && baseBusca.replace(RE_NAO_LETRA, "").length >= 6) {
    buscasFinais = [baseBusca];
  }
  return {
    linha,
    artista,
    artistaBusca,
    chaveArtista: tokensArtista.join(" "),
    base,
    mix,
    original,
    remixer,
    pedeOriginal: original && mixNormalizado !== "",
    duracao: 0,
    tokensArtista,
    artistaJunto: tokensArtista.join(""),
    tokensBase,
    tokensMix,
    todas,
    proibidas: PALAVRAS_DE_VERSAO.filter((p) => !todas.includes(p)),
    buscas,
    buscasFinais
  };
}
function decodificarTexto(dados) {
  const [a, b] = dados;
  if (a === 255 && b === 254) return new TextDecoder("utf-16le").decode(dados);
  if (a === 254 && b === 255) return new TextDecoder("utf-16be").decode(dados);
  return new TextDecoder("utf-8").decode(dados);
}
function linhasDoTexto(texto2) {
  const linhas = texto2.split(/\r\n|\n|\r/);
  if (linhas.at(-1) === "") linhas.pop();
  return linhas;
}
function lerCsv(texto2, separador) {
  const registros = [];
  let campos = [];
  let campo = "";
  let i = 0;
  const fimDeLinha = () => texto2[i] === "\r" || texto2[i] === "\n";
  const fecharRegistro = () => {
    campos.push(campo);
    if (campos.length > 1 || campos[0] !== "") registros.push(campos);
    campos = [];
    campo = "";
  };
  while (i < texto2.length) {
    const c = texto2[i] ?? "";
    if (c === separador) {
      campos.push(campo);
      campo = "";
      i++;
    } else if (fimDeLinha()) {
      if (texto2[i] === "\r" && texto2[i + 1] === "\n") i++;
      i++;
      fecharRegistro();
    } else if (campo === "" && (c === " " || c === "	")) {
      i++;
    } else if (c === '"' && campo === "") {
      i++;
      while (i < texto2.length) {
        if (texto2[i] === '"') {
          if (texto2[i + 1] !== '"') break;
          i++;
        }
        campo += texto2[i];
        i++;
      }
      i++;
      while (texto2[i] === " " || texto2[i] === "	") i++;
    } else {
      campo += c;
      i++;
    }
  }
  if (campo !== "" || campos.length > 0) fecharRegistro();
  return registros;
}
const COLUNA_TITULO = /^(track name|track|title|titulo|título|name|song|musica|música|faixa)$/iu;
const COLUNA_ARTISTA = /^(artist name\(s\)|artist name|artists?|artista\(s\)|artistas?)$/iu;
const COLUNA_DURACAO = /^(track duration \(ms\)|duration \(ms\)|duration_ms|dura[cç][aã]o \(ms\))$/iu;
const VARIOS_ARTISTAS = new RegExp(`${ESPACO}*[;|]${ESPACO}*`, "u");
const SUFIXO_DE_MIX = new RegExp(
  `${ESPACO}+-${ESPACO}+((?:[^-]*?)${INICIO_DE_PALAVRA}(?:Remix|Mix|Edit|Version|Rework|Dub|VIP|Bootleg)${FIM_DE_PALAVRA}.*)$`,
  "iu"
);
const NUMERO = new RegExp(`^${ESPACO}*[+-]?(\\d+(\\.\\d*)?|\\.\\d+)([eE][+-]?\\d+)?${ESPACO}*$`, "u");
function lerDaPlanilha(texto2) {
  const primeira = linhasDoTexto(texto2)[0] ?? "";
  const separador = primeira.split(";").length > primeira.split(",").length ? ";" : ",";
  let registros = lerCsv(texto2, separador);
  if (registros[0]?.[0]?.startsWith("#TYPE")) registros = registros.slice(1);
  const [cabecalho, ...linhas] = registros;
  if (!cabecalho || linhas.length === 0) return [];
  const iTitulo = cabecalho.findIndex((c) => COLUNA_TITULO.test(c));
  const iArtista = cabecalho.findIndex((c) => COLUNA_ARTISTA.test(c));
  if (iTitulo < 0 || iArtista < 0) {
    throw new Error(`CSV sem colunas de titulo/artista reconhecidas. Colunas: ${cabecalho.join(", ")}`);
  }
  const iDuracao = cabecalho.findIndex((c) => COLUNA_DURACAO.test(c));
  const saida = [];
  linhas.forEach((r, n) => {
    const artista = (r[iArtista] ?? "").split(VARIOS_ARTISTAS)[0] ?? "";
    const titulo = (r[iTitulo] ?? "").replace(SUFIXO_DE_MIX, " ($1)");
    let duracao = 0;
    const bruto = r[iDuracao] ?? "";
    if (iDuracao >= 0 && NUMERO.test(bruto)) {
      const ms = Number(bruto);
      if (ms > 0) duracao = arredondar(ms / 1e3);
    }
    if (titulo) saida.push({ linha: limparLinha(`${artista} - ${titulo}`), linhaDeOrigem: n + 2, duracao });
  });
  return saida;
}
function lerDoTexto(texto2) {
  const saida = [];
  linhasDoTexto(texto2).forEach((l, n) => {
    const t = aparar(l);
    if (!t || t.startsWith("#")) return;
    const duracao = duracaoDaLinha(t);
    const linha = limparLinha(t);
    if (linha) saida.push({ linha, linhaDeOrigem: n + 1, duracao });
  });
  return saida;
}
function lerLista(nome, texto2) {
  return nome.toLowerCase().endsWith(".csv") ? lerDaPlanilha(texto2) : lerDoTexto(texto2);
}
const PYTHON = "import sys; from beets.ui import main; main(sys.argv[1:])";
function beetsPeloDocker(o) {
  const base = [
    "compose",
    "exec",
    "-T",
    "-w",
    "/data",
    "soulbeet",
    "/usr/bin/python3",
    "-c",
    PYTHON,
    "-c",
    "/config/config.yaml",
    "-l",
    o.biblioteca
  ];
  function rodar(args, comErros) {
    const [comando, todos] = o.dockerDuble ? [process.execPath, [o.dockerDuble, ...base, ...args]] : ["docker", [...base, ...args]];
    return new Promise((resolver) => {
      const pedacos = [];
      const fim = (codigo) => resolver({ codigo, saida: linhasDoTexto(Buffer.concat(pedacos).toString("utf8")) });
      let filho;
      try {
        filho = spawn(comando, todos, {
          cwd: o.raiz,
          windowsHide: true,
          // fora do Windows, o Ctrl+C vai para o grupo todo: a importação em andamento precisa terminar
          detached: process.platform !== "win32",
          stdio: ["ignore", "pipe", comErros ? "pipe" : "ignore"]
        });
      } catch {
        fim(null);
        return;
      }
      filho.stdout?.on("data", (d) => pedacos.push(d));
      filho.stderr?.on("data", (d) => pedacos.push(d));
      filho.once("error", () => fim(null));
      filho.once("close", (codigo) => fim(codigo));
    });
  }
  return {
    async listarBiblioteca() {
      const r = await rodar(["ls", "-f", "$id|||$artist|||$title"], false);
      return r.codigo === 0 ? r.saida : null;
    },
    importar: (caminhos2) => rodar(["-d", o.pasta, "import", "-q", "-s", ...caminhos2], true)
  };
}
const discoReal = {
  ler(caminho) {
    try {
      return readFileSync(caminho);
    } catch {
      return null;
    }
  },
  existe: (caminho) => existsSync(caminho),
  modificadoEm(caminho) {
    try {
      return statSync(caminho).mtimeMs;
    } catch {
      return null;
    }
  },
  tamanho(caminho) {
    try {
      return statSync(caminho).size;
    } catch {
      return null;
    }
  },
  gravar: (caminho, texto2) => writeFileSync(caminho, texto2, "utf8"),
  anexar: (caminho, texto2) => appendFileSync(caminho, texto2, "utf8"),
  apagar: (caminho) => rmSync(caminho, { force: true }),
  criarPasta: (caminho) => {
    mkdirSync(caminho, { recursive: true });
  },
  arquivos(pasta) {
    const saida = [];
    const visitar = (dir) => {
      let itens;
      try {
        itens = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const item of itens) {
        const caminho = join(dir, item.name);
        if (item.isDirectory()) visitar(caminho);
        else {
          const quando = this.modificadoEm(caminho);
          if (quando !== null) saida.push({ caminho, nome: item.name, modificadoEm: quando });
        }
      }
    };
    visitar(pasta);
    return saida;
  }
};
class ErroDoSlskd extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
    this.name = "ErroDoSlskd";
  }
  status;
}
const LIMITE_MS = 3e4;
function escaparUrl(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}
const lista$1 = (v) => Array.isArray(v) ? v : v ? [v] : [];
function slskdHttp(url, chave, limiteMs = LIMITE_MS) {
  async function chamar(metodo, caminho, corpo) {
    let resposta;
    let texto2;
    try {
      resposta = await fetch(`${url}/api/v0${caminho}`, {
        method: metodo,
        headers: {
          "X-API-Key": chave,
          ...corpo === void 0 ? {} : { "Content-Type": "application/json; charset=utf-8" }
        },
        body: corpo === void 0 ? null : JSON.stringify(corpo),
        signal: AbortSignal.timeout(limiteMs)
      });
      texto2 = await resposta.text();
    } catch (e) {
      const erro = e;
      throw new ErroDoSlskd(`sem resposta do slskd (${erro.cause?.code ?? erro.name})`, 0);
    }
    if (!resposta.ok) throw new ErroDoSlskd(`o slskd respondeu HTTP ${resposta.status}`, resposta.status);
    try {
      return texto2 ? JSON.parse(texto2) : null;
    } catch {
      return texto2;
    }
  }
  const objeto2 = async (caminho) => {
    const r = await chamar("GET", caminho);
    return typeof r === "object" && r !== null ? r : {};
  };
  return {
    aplicacao: () => objeto2("/application"),
    varrerCompartilhamentos: async () => {
      await chamar("PUT", "/shares");
    },
    criarBusca: async (corpo) => {
      await chamar("POST", "/searches", corpo);
    },
    busca: (id) => objeto2(`/searches/${id}`),
    respostas: async (id) => lista$1(await chamar("GET", `/searches/${id}/responses`)),
    pararBusca: async (id) => {
      await chamar("PUT", `/searches/${id}`);
    },
    apagarBusca: async (id) => {
      await chamar("DELETE", `/searches/${id}`);
    },
    baixar: async (usuario, arquivo, tamanho) => {
      await chamar("POST", `/transfers/downloads/${escaparUrl(usuario)}`, [{ filename: arquivo, size: tamanho }]);
    },
    transferencias: async () => lista$1(await chamar("GET", "/transfers/downloads")),
    cancelarTransferencia: async (usuario, id) => {
      await chamar("DELETE", `/transfers/downloads/${escaparUrl(usuario)}/${id}?remove=true`);
    }
  };
}
function musicBrainzHttp(relogio, contato, url = "https://musicbrainz.org/ws/2/recording") {
  const agente = `soulcrate-baixar-lista/1.1 ( ${contato || "uso pessoal"} )`;
  let fora = false;
  let falhas = 0;
  let ultima = 0;
  return {
    disponivel: () => !fora,
    async gravacoes(consulta, limite, inicio) {
      if (fora) return null;
      const endereco = `${url}?fmt=json&limit=${limite}&offset=${inicio}&query=${escaparUrl(consulta)}`;
      for (let tentativa = 1; tentativa <= 4; tentativa++) {
        const espera = 1100 - (relogio.agora() - ultima);
        if (espera > 0) await relogio.dormir(Math.round(espera));
        ultima = relogio.agora();
        let status = 0;
        try {
          const r = await fetch(endereco, {
            headers: { Accept: "application/json", "User-Agent": agente },
            signal: AbortSignal.timeout(2e4)
          });
          status = r.status;
          if (r.ok) {
            const corpo = JSON.parse(await r.text());
            falhas = 0;
            return corpo.error ? null : corpo;
          }
        } catch {
        }
        if (status === 400 || status === 404) {
          falhas = 0;
          return null;
        }
        if (status === 503 || status === 429) {
          await relogio.dormir(2e3 * tentativa);
          continue;
        }
        if (tentativa >= 3) break;
        await relogio.dormir(2e3);
      }
      falhas++;
      if (falhas >= 3) fora = true;
      return null;
    }
  };
}
function relogioReal() {
  const acordar = /* @__PURE__ */ new Set();
  let interrompido = false;
  return {
    agora: () => Date.now(),
    dormir(ms) {
      if (interrompido) return Promise.resolve();
      return new Promise((resolver) => {
        const fim = () => {
          clearTimeout(timer);
          acordar.delete(fim);
          resolver();
        };
        const timer = setTimeout(fim, ms);
        acordar.add(fim);
      });
    },
    interromper() {
      interrompido = true;
      for (const fim of [...acordar]) fim();
    }
  };
}
const CORES = {
  vermelho: "redBright",
  verde: "greenBright",
  amarelo: "yellowBright",
  amareloEscuro: "yellow",
  ciano: "cyanBright",
  cianoEscuro: "cyan",
  cinza: "white",
  cinzaEscuro: "gray"
};
function telaDoTerminal(saida) {
  return {
    escrever(texto2, cor) {
      saida.write(`${cor && saida.isTTY ? styleText(CORES[cor], texto2, { stream: saida }) : texto2}
`);
    }
  };
}
function manterAcordado(pid = process.pid, plataforma = process.platform) {
  let ajudante = null;
  return {
    ligar() {
      if (plataforma !== "win32" || ajudante) return;
      const script = [
        `Add-Type -Namespace Win32 -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'`,
        `[void][Win32.Power]::SetThreadExecutionState([uint32]"0x80000001")`,
        `Wait-Process -Id ${pid}`
      ].join("\n");
      try {
        ajudante = spawn(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
          { windowsHide: true, stdio: "ignore" }
        );
        ajudante.on("error", () => void 0);
        ajudante.unref();
      } catch {
        ajudante = null;
      }
    },
    desligar() {
      ajudante?.kill();
      ajudante = null;
    }
  };
}
function nomeDoProcesso(pid, plataforma = process.platform) {
  try {
    if (plataforma === "win32") {
      const r2 = spawnSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], {
        encoding: "utf8",
        windowsHide: true
      });
      return /^"(.+?)(?:\.exe)?",/im.exec(r2.stdout ?? "")?.[1] ?? null;
    }
    const r = spawnSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" });
    const nome = (r.stdout ?? "").trim().split("/").pop();
    return nome || null;
  } catch {
    return null;
  }
}
function semAspas(valor) {
  return valor.trim().replace(/^"+|"+$/g, "").replace(/^'+|'+$/g, "");
}
function lerEnv(texto2) {
  const mapa = /* @__PURE__ */ new Map();
  for (const linha of texto2.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(linha);
    if (m?.[1] !== void 0) mapa.set(m[1], semAspas(m[2] ?? ""));
  }
  return mapa;
}
const BOM = String.fromCharCode(65279);
const comQuebras = (linhas) => linhas.map((l) => `${l}\r
`).join("");
function gravarLinhas(disco, caminho, linhas) {
  disco.gravar(caminho, BOM + comQuebras(linhas));
}
function anexarLinhas(disco, caminho, linhas) {
  const texto2 = comQuebras(linhas);
  if (disco.existe(caminho)) disco.anexar(caminho, texto2);
  else disco.gravar(caminho, BOM + texto2);
}
function lerLinhas(disco, caminho) {
  const dados = disco.ler(caminho);
  return dados === null ? null : linhasDoTexto(decodificarTexto(dados));
}
const NOME_DA_VERSAO = {
  extended: "extended mix",
  original: "original mix",
  club: "club mix",
  vip: "vip mix",
  semnome: "sem versao no nome",
  radioedit: "radio edit"
};
function ehVersao(s) {
  return Object.hasOwn(NOME_DA_VERSAO, s);
}
function lerVersoes(texto2) {
  if (!aparar(texto2)) return null;
  const ordem = /* @__PURE__ */ new Map();
  let posicao = 0;
  for (const grupo of texto2.split(",")) {
    const nomes = grupo.split("+").map((n) => aparar(n).toLowerCase()).filter(Boolean);
    if (nomes.length === 0) continue;
    for (const n of nomes) {
      if (!ehVersao(n)) {
        throw new Error(`Versao desconhecida em -Versoes: '${n}'. Use: ${Object.keys(NOME_DA_VERSAO).join(", ")}.`);
      }
      if (ordem.has(n)) throw new Error(`Versao repetida em -Versoes: '${n}'.`);
      ordem.set(n, posicao);
    }
    posicao++;
  }
  if (ordem.size === 0) throw new Error("-Versoes precisa de pelo menos uma versao.");
  return ordem;
}
function versaoDoArquivo(rotulos) {
  const achou = /* @__PURE__ */ new Set();
  for (const l of rotulos) {
    if (/^radio (edit|mix|version|cut)$/.test(l)) achou.add("radioedit");
    else if (/^extended( mix| version)?$/.test(l)) achou.add("extended");
    else if (/^club (mix|version)$/.test(l)) achou.add("club");
    else if (/^vip( mix| version)?$/.test(l)) achou.add("vip");
    else if (/^original( mix| version)?$/.test(l)) achou.add("original");
  }
  const ordem = ["radioedit", "extended", "club", "vip", "original"];
  return ordem.find((v) => achou.has(v)) ?? "semnome";
}
const PEDE_ORIGINAL = /* @__PURE__ */ new Map([
  ["original", 0],
  ["semnome", 0]
]);
function versoesAceitas(pedido, ordem) {
  if (!ordem || !pedido.original) return null;
  return pedido.pedeOriginal ? PEDE_ORIGINAL : ordem;
}
function formatarDuracao(segundos) {
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}
function folgaDaDuracao(referencia) {
  return Math.max(5, arredondar(referencia * 0.02));
}
function regraDoMotivo(motivo) {
  if (/^versao e formato: /i.test(motivo)) return "ambas";
  if (/^(mix diferente|outra versao|versao nao aceita|duracao diferente|curta para a versao)/i.test(motivo)) {
    return "versao";
  }
  if (/^(formato |mp3 |aac )/i.test(motivo)) return "formato";
  return "";
}
function recusadaPela(motivos) {
  let versao = 0;
  let formato = 0;
  let ambas = 0;
  for (const m of motivos) {
    const regra = regraDoMotivo(m);
    if (regra === "versao") versao++;
    else if (regra === "formato") formato++;
    else if (regra === "ambas") ambas++;
  }
  if (versao + formato + ambas === 0) return "";
  if (formato === 0 && ambas === 0) return "versao";
  if (versao === 0 && ambas === 0) return "formato";
  return "versao-e-formato";
}
const CODIGO = {
  concluido: 0,
  erro: 1,
  parado: 2,
  slskdFora: 3,
  config: 4,
  jaRodando: 5,
  interrompido: 130
};
class ErroDoLote extends Error {
  constructor(codigo, message) {
    super(message);
    this.codigo = codigo;
    this.name = "ErroDoLote";
  }
  codigo;
}
function naRaiz(raiz, caminho) {
  return isAbsolute(caminho) ? caminho : resolve(raiz, caminho);
}
function caminhoRelativo(raiz, caminho) {
  let completo = resolve(raiz, caminho);
  const base = resolve(raiz).replace(/[\\/]+$/, "") + sep;
  if (completo.toLowerCase().startsWith(base.toLowerCase())) completo = completo.slice(base.length);
  return completo.replace(/\\/g, "/");
}
function lerEnvDaRaiz(disco, raiz) {
  const dados = disco.ler(resolve(raiz, ".env"));
  return dados === null ? /* @__PURE__ */ new Map() : lerEnv(decodificarTexto(dados));
}
function chaveDoSlskd(disco, raiz, env) {
  const doEnv = env.get("SLSKD_API_KEY_SOULBEET");
  if (doEnv) return doEnv;
  for (const linha of lerLinhas(disco, resolve(raiz, "slskd", "slskd.yml")) ?? []) {
    const m = /^\s*key:\s*([0-9a-z]+)/i.exec(linha);
    if (m?.[1]) return m[1];
  }
  return "";
}
function caminhos(raiz, p, env) {
  return {
    raiz,
    lista: naRaiz(raiz, p.Lista),
    downloads: resolve(raiz, env.get("DOWNLOADS_DIR") || "./downloads"),
    lotes: resolve(raiz, "lotes"),
    eventos: p.Eventos ? naRaiz(raiz, p.Eventos) : null,
    parada: p.ArquivoParada ? naRaiz(raiz, p.ArquivoParada) : null
  };
}
function nomeDaLista(caminho) {
  return basename(caminho, extname(caminho)).replace(/[^\p{L}\p{Mn}\p{Nd}\p{Pc}-]+/gu, "_");
}
function conferirParametros(disco, p, chave, lista2) {
  if (!chave && !p.SoAnalisar) {
    throw new ErroDoLote(
      CODIGO.config,
      "API key do slskd nao encontrada (.env SLSKD_API_KEY_SOULBEET ou slskd\\slskd.yml)."
    );
  }
  if (!p.SoAnalisar && !disco.existe(lista2)) {
    throw new ErroDoLote(CODIGO.config, `Arquivo de lista nao encontrado: ${lista2}`);
  }
  if (p.IdExecucao && !/^[A-Za-z0-9_-]{1,64}$/.test(p.IdExecucao)) {
    throw new ErroDoLote(
      CODIGO.config,
      `-IdExecucao invalido: use so letras, numeros, - e _ (ate 64): ${p.IdExecucao}`
    );
  }
  let versoes;
  try {
    versoes = lerVersoes(p.Versoes);
  } catch (e) {
    throw new ErroDoLote(CODIGO.config, e.message);
  }
  if (p.DuracaoMinima < 0 || p.DuracaoMinima > 3600) {
    throw new ErroDoLote(CODIGO.config, `-DuracaoMinima invalido: use de 0 a 3600 segundos: ${p.DuracaoMinima}`);
  }
  return versoes;
}
function lerMemoria(disco, arquivo) {
  const memoria = /* @__PURE__ */ new Map();
  for (const linha of lerLinhas(disco, arquivo) ?? []) {
    const [status, chave] = linha.split("	");
    if (status !== void 0 && chave !== void 0) memoria.set(chave.toLowerCase(), status);
  }
  return memoria;
}
function registrarNaMemoria(disco, arquivo, status, chave, linha) {
  try {
    anexarLinhas(disco, arquivo, [`${status}	${chave}	${linha}`]);
  } catch {
  }
}
function statusQuePulam(retentar) {
  const pulam = ["importada", "baixada", "baixada (beets falhou)", "ja na biblioteca"];
  if (!retentar) pulam.push("nao encontrada", "falhou");
  return new Set(pulam);
}
const EXTRAS_PERMITIDAS = /* @__PURE__ */ new Set([
  "original",
  "mix",
  "extended",
  "version",
  "club",
  "feat",
  "ft",
  "featuring",
  "and",
  "the",
  "vs",
  "x",
  "e",
  "official",
  "audio",
  "hq",
  "kbps",
  "mp3",
  "flac",
  "wav",
  "aiff",
  "www",
  "free",
  "download",
  "master",
  "mastered",
  "remastered",
  "remaster"
]);
function distancia(a, b, max) {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  const largura = lb + 1;
  const d = new Array((la + 1) * largura).fill(0);
  const em = (i, j) => d[i * largura + j] ?? 0;
  for (let i = 0; i <= la; i++) d[i * largura] = i;
  for (let j = 0; j <= lb; j++) d[j] = j;
  for (let i = 1; i <= la; i++) {
    let menorDaLinha = Number.MAX_SAFE_INTEGER;
    for (let j = 1; j <= lb; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(em(i - 1, j) + 1, em(i, j - 1) + 1, em(i - 1, j - 1) + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, em(i - 2, j - 2) + 1);
      d[i * largura + j] = v;
      if (v < menorDaLinha) menorDaLinha = v;
    }
    if (menorDaLinha > max) return max + 1;
  }
  return em(la, lb);
}
function tolerancia(p) {
  if (p.length >= 7) return 2;
  return p.length >= 5 ? 1 : 0;
}
const SO_DIGITOS = new RegExp("^\\p{Nd}+$", "u");
function contemPalavra(t, lista2, toleraGrafia) {
  if (lista2.includes(t)) return true;
  const k = tolerancia(t);
  if (k === 0 || !toleraGrafia) return false;
  for (const w of lista2) {
    if (w.length < 4 || t[0] !== w[0] || Math.abs(t.length - w.length) > k || SO_DIGITOS.test(w)) continue;
    const dist = distancia(t, w, k);
    if (dist <= 1 && tolerancia(w) >= 1) return true;
    if (dist === 2 && k >= 2 && t.at(-1) === w.at(-1)) return true;
  }
  return false;
}
function temTitulo(preciso, textoNormalizado, toleraGrafia) {
  if (temTodas(preciso, textoNormalizado)) return true;
  const lista2 = textoNormalizado.split(" ").filter(Boolean);
  return preciso.every((t) => contemPalavra(t, lista2, toleraGrafia));
}
function palavraConhecida(pedido, w, toleraGrafia) {
  if (EXTRAS_PERMITIDAS.has(w) || SO_DIGITOS.test(w) || /^(1[0-2]|[1-9])[ab]$/.test(w)) return true;
  return contemPalavra(w, pedido.todas, toleraGrafia);
}
function temArtista(pedido, textoNormalizado) {
  if (pedido.tokensArtista.length === 0) return true;
  if (temTodas(pedido.tokensArtista, textoNormalizado)) return true;
  return temAlguma([pedido.artistaJunto], textoNormalizado);
}
const RE_TRECHOS = new RegExp(`${ESPACO}+[-–—]${ESPACO}+`, "u");
const RE_ESPACO = new RegExp(ESPACO, "u");
function dividirTrechos(nomeSemParenteses) {
  let s = nomeSemParenteses;
  if (!RE_ESPACO.test(s) || s.includes("_") && !s.includes(" - ")) s = s.replace(/_/g, " ").replace(/-/g, " - ");
  return s.split(RE_TRECHOS).filter((t) => aparar(t) !== "");
}
function montarBiblioteca(linhas) {
  const indice = /* @__PURE__ */ new Map();
  let total = 0;
  for (const linha of linhas) {
    const i = linha.indexOf("|||");
    const j = i < 0 ? -1 : linha.indexOf("|||", i + 3);
    if (j < 0) continue;
    const id = linha.slice(0, i).trim();
    if (!/^[+-]?\d+$/.test(id)) continue;
    const faixa = {
      id: Number(id),
      artista: normalizar(linha.slice(i + 3, j)),
      titulo: normalizar(linha.slice(j + 3))
    };
    for (const palavra of new Set(faixa.artista.split(" "))) {
      if (!palavra) continue;
      const lista2 = indice.get(palavra);
      if (lista2) lista2.push(faixa);
      else indice.set(palavra, [faixa]);
    }
    total++;
  }
  return { total, indice };
}
function acharNaBiblioteca(biblioteca, pedido) {
  const primeira = pedido.tokensArtista[0];
  if (!biblioteca || primeira === void 0) return null;
  for (const faixa of biblioteca.indice.get(primeira) ?? []) {
    if (!temTodas(pedido.tokensBase, faixa.titulo)) continue;
    if (!temArtista(pedido, `${faixa.artista} ${faixa.titulo}`)) continue;
    if (pedido.tokensMix.length > 0 && !temTodas(pedido.tokensMix, faixa.titulo)) continue;
    const palavras2 = faixa.titulo.split(" ");
    if (!pedido.proibidas.some((p) => palavras2.includes(p))) return faixa;
  }
  return null;
}
async function analisarLista(d, p) {
  const { disco, caminhos: caminhos2 } = d;
  const lista2 = caminhos2.lista;
  try {
    const dados = disco.ler(lista2);
    if (dados === null) throw new Error(`Arquivo de lista nao encontrado: ${lista2}`);
    const linhasDaLista = lerLista(lista2, decodificarTexto(dados));
    const memoria = lerMemoria(disco, resolve(caminhos2.lotes, `estado-${nomeDaLista(lista2)}.tsv`));
    const pulam = statusQuePulam(p.Retentar);
    let biblioteca = null;
    if (p.AnalisarBiblioteca) {
      const lidas = await d.beets.listarBiblioteca();
      biblioteca = lidas === null ? null : montarBiblioteca(lidas);
    }
    const vistas = /* @__PURE__ */ new Map();
    const linhas = [];
    const conta = { unicas: 0, repetidas: 0, feitas: 0, naBiblioteca: 0 };
    for (const item of linhasDaLista) {
      const pedido = interpretarLinha(item.linha);
      const chave = normalizar(item.linha);
      const avisos = [];
      if (item.linha.indexOf(" - ") <= 0) {
        avisos.push("sem ' - ' entre artista e titulo: a linha inteira vira o titulo e o artista nao e conferido");
      } else if (pedido.tokensBase.length === 0) avisos.push("titulo vazio");
      if (pedido.remixer) avisos.push("o artista da linha e o remixer: o artista original sera aceito livremente");
      const e = {
        sourceLine: item.linhaDeOrigem,
        line: item.linha,
        key: chave,
        artist: pedido.artista,
        title: pedido.base,
        mix: pedido.mix,
        duration: item.duracao > 0 ? item.duracao : null,
        original: pedido.original,
        remixer: pedido.remixer,
        queries: pedido.buscas,
        status: "nova",
        duplicateOf: null,
        previous: null,
        warnings: avisos,
        libraryId: null
      };
      const primeira = vistas.get(chave);
      if (!chave) e.status = "ignorada";
      else if (primeira !== void 0) {
        e.status = "repetida";
        e.duplicateOf = primeira;
        conta.repetidas++;
      } else {
        vistas.set(chave, item.linhaDeOrigem);
        conta.unicas++;
        const naBiblioteca = acharNaBiblioteca(biblioteca, pedido);
        if (naBiblioteca) e.libraryId = naBiblioteca.id;
        const antes = memoria.get(chave);
        if (antes !== void 0) e.previous = antes;
        if (antes !== void 0 && pulam.has(antes.toLowerCase())) {
          e.status = "ja feita";
          conta.feitas++;
        } else if (naBiblioteca) {
          e.status = "ja na biblioteca";
          conta.naBiblioteca++;
        }
      }
      linhas.push(e);
    }
    return {
      v: 1,
      ok: true,
      list: lista2,
      total: linhasDaLista.length,
      unique: conta.unicas,
      duplicates: conta.repetidas,
      alreadyDone: conta.feitas,
      libraryChecked: biblioteca !== null,
      inLibrary: biblioteca === null ? null : conta.naBiblioteca,
      toProcess: conta.unicas - conta.feitas - conta.naBiblioteca,
      lines: linhas
    };
  } catch (erro) {
    return { v: 1, ok: false, list: lista2, error: erro.message };
  }
}
const dois = (n) => String(n).padStart(2, "0");
function fuso(d) {
  const minutos = -d.getTimezoneOffset();
  const sinal = minutos < 0 ? "-" : "+";
  const m = Math.abs(minutos);
  return `${sinal}${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
}
const data = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
const hora = (d) => `${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
function carimboDoEvento(ms) {
  const d = new Date(ms);
  return `${data(d)}T${hora(d)}.${String(d.getMilliseconds()).padStart(3, "0")}${fuso(d)}`;
}
function carimboComFuso(ms) {
  const d = new Date(ms);
  return `${data(d)}T${hora(d)}${fuso(d)}`;
}
function carimboSemFuso(ms) {
  const d = new Date(ms);
  return `${data(d)}T${hora(d)}`;
}
function idDaExecucao(ms) {
  const d = new Date(ms);
  return `${data(d).replace(/-/g, "")}-${hora(d).replace(/:/g, "")}`;
}
const horaMinuto = (ms) => hora(new Date(ms)).slice(0, 5);
const horaCompleta = (ms) => hora(new Date(ms));
const VERSAO_EVENTOS = 1;
function criarEmissor(disco, relogio, arquivo) {
  return ({ type, ...campos }) => {
    if (!arquivo) return;
    const linha = JSON.stringify({ v: VERSAO_EVENTOS, t: carimboDoEvento(relogio.agora()), type, ...campos });
    try {
      disco.anexar(arquivo, `${linha}
`);
    } catch {
    }
  };
}
class Contador {
  itens = /* @__PURE__ */ new Map();
  somar(chave, quanto = 1) {
    const k = chave.toLowerCase();
    const item = this.itens.get(k);
    if (item) item.total += quanto;
    else this.itens.set(k, { chave, total: quanto });
  }
  total(chave) {
    return this.itens.get(chave.toLowerCase())?.total ?? 0;
  }
  get tamanho() {
    return this.itens.size;
  }
  chaves() {
    return [...this.itens.values()].map((i) => i.chave);
  }
  /** Do maior total para o menor; empate na ordem em que apareceram. */
  emOrdem() {
    return [...this.itens.values()].sort((a, b) => b.total - a.total).map((i) => ({ ...i }));
  }
}
function montarEtapas(pedido, faixasPorArtista, semBuscaArtista) {
  const usaArtista = !semBuscaArtista && pedido.tokensArtista.length > 0 && pedido.artistaBusca !== "";
  const artistaPrimeiro = usaArtista && faixasPorArtista(pedido.chaveArtista) >= 2;
  const etapas = [];
  const artista = { tipo: "artist", busca: pedido.artistaBusca };
  if (artistaPrimeiro) etapas.push(artista);
  for (const busca of pedido.buscas) etapas.push({ tipo: "q", busca });
  if (usaArtista && !artistaPrimeiro) etapas.push(artista);
  const jaTem = pedido.buscas.map((b) => b.toLowerCase());
  for (const busca of pedido.buscasFinais) {
    if (!jaTem.includes(busca.toLowerCase())) etapas.push({ tipo: "q", busca });
  }
  return etapas;
}
const FORMATO_POR_NIVEL = ["FLAC", "WAV", "AIFF", "MP3 320", "AAC", "MP3 256/VBR"];
const inteiro = (n) => typeof n === "number" && Number.isFinite(n) ? arredondar(n) : 0;
const COLCHETES_NO_COMECO = new RegExp(`\\]${ESPACO}*\\[`, "gu");
const SO_COLCHETES = new RegExp(`^${ESPACO}*\\[`, "u");
function abrirColchetes(nome) {
  if (/[a-z]/i.test(semParenteses(nome)) || !SO_COLCHETES.test(nome)) return nome;
  return aparar(nome).replace(/^\[/, "").replace(/\]$/, "").replace(COLCHETES_NO_COMECO, " - ");
}
const normalizarSemParenteses = (s) => normalizar(semParenteses(s));
function avaliarArquivo(pedido, f, regras) {
  const nomeCompleto = String(f.filename ?? "");
  const ext = extensao(nomeCompleto);
  if (!ehAudio(ext)) return null;
  const partes = nomeCompleto.split(/[\\/]/);
  const nome = abrirColchetes(semExtensao(partes.at(-1) ?? ""));
  const parenteses = entreParenteses(nome).join(" ");
  const semPar = semParenteses(nome);
  const fim = partes.slice(-3).slice(0, Math.min(2, partes.length - 1));
  const caminho = [...fim, nome].join(" ");
  const tem = (preciso, texto2) => temTodas(preciso, texto2);
  const tituloOk = temTitulo(pedido.tokensBase, normalizar(semPar), regras.toleraGrafia);
  const dosParenteses = normalizar(parenteses);
  let artistaOk = temArtista(pedido, pedido.remixer ? normalizar(caminho) : normalizarSemParenteses(caminho));
  if (!artistaOk && pedido.tokensMix.length > 0 && temArtista(pedido, dosParenteses)) {
    artistaOk = tem(pedido.tokensMix, dosParenteses);
  }
  const score = (tituloOk ? 2 : 0) + (artistaOk ? 1 : 0);
  const recusa = (motivo, s = score) => ({ serve: false, motivo, score: s });
  if (f.isLocked) return recusa("bloqueado pelo usuario");
  if (f.length && inteiro(f.length) < 90) return recusa("curto demais (previa)");
  if (!tituloOk) return recusa("titulo diferente");
  if (!artistaOk) return recusa("artista nao aparece");
  let porqueVersao = "";
  if (pedido.tokensMix.length > 0) {
    if (!tem(pedido.tokensMix, normalizar(parenteses || semPar))) porqueVersao = "mix diferente";
  }
  const artistaNoNome = temArtista(pedido, normalizar(nome));
  const trechos = porqueVersao ? [] : dividirTrechos(semPar);
  let aproximado = "";
  let tituloNoProprioTrecho = false;
  let outrasPalavras = false;
  const tituloEhArtista = pedido.tokensArtista.length > 0 && pedido.tokensBase.every((t) => pedido.tokensArtista.includes(t));
  for (const trecho of trechos) {
    const n = normalizar(trecho);
    const doTrecho = palavras(trecho).filter((p) => !new RegExp("^\\p{Nd}+$", "u").test(p));
    if (doTrecho.length === 0) continue;
    const ehDoArtista = pedido.tokensArtista.length > 0 && temAlguma(pedido.tokensArtista, n);
    if (temTitulo(pedido.tokensBase, n, regras.toleraGrafia) && !ehDoArtista) tituloNoProprioTrecho = true;
    if (ehDoArtista) continue;
    const partesDoTrecho = n.split(" ");
    const temAlgoDoTitulo = pedido.tokensBase.some((t) => contemPalavra(t, partesDoTrecho, regras.toleraGrafia));
    if (!temAlgoDoTitulo) {
      outrasPalavras = true;
      if (pedido.remixer) continue;
      if (!artistaNoNome) return recusa(`outro artista no nome: '${aparar(trecho)}'`);
      continue;
    }
    for (const w of doTrecho) {
      if (palavraConhecida(pedido, w, regras.toleraGrafia)) continue;
      if (regras.tituloAproximado && !aproximado) {
        aproximado = aparar(trecho);
        break;
      }
      return recusa(`palavra a mais no titulo: '${w}'`);
    }
  }
  if (!tituloNoProprioTrecho && outrasPalavras && trechos.length > 1 && !tituloEhArtista) {
    return recusa("titulo so aparece junto do nome do artista");
  }
  const aceitas = versoesAceitas(pedido, regras.versoes);
  let posicaoDaVersao = 0;
  let versao = "";
  if (aceitas) {
    const rotulos = [...entreParenteses(nome).map(normalizar), ...trechos.map(normalizar)];
    const v = versaoDoArquivo(rotulos);
    versao = v;
    const posicao = aceitas.get(v);
    if (posicao !== void 0) posicaoDaVersao = posicao;
    else if (!porqueVersao) porqueVersao = `versao nao aceita ('${NOME_DA_VERSAO[v]}')`;
  }
  if (!porqueVersao) {
    const palavrasDoNome = normalizar(nome).split(" ");
    const livres = versao === "radioedit" ? ["radio", "edit"] : versao === "vip" ? ["vip"] : [];
    const proibida = pedido.proibidas.find((b) => !livres.includes(b) && palavrasDoNome.includes(b));
    if (proibida !== void 0) porqueVersao = `outra versao ('${proibida}')`;
  }
  const segundos = f.length ? inteiro(f.length) : 0;
  let duracaoConferida = false;
  if (!porqueVersao && segundos > 0) {
    const referencia = regras.versoes ? pedido.duracao : 0;
    if (referencia > 0) {
      duracaoConferida = true;
      if (Math.abs(segundos - referencia) > folgaDaDuracao(referencia)) {
        porqueVersao = `duracao diferente (${formatarDuracao(segundos)}, a linha pede ${formatarDuracao(referencia)})`;
      }
    } else if (regras.duracaoMinima > 0 && pedido.original) {
      duracaoConferida = true;
      if (segundos < regras.duracaoMinima) {
        porqueVersao = `curta para a versao (${formatarDuracao(segundos)}, minimo ${formatarDuracao(regras.duracaoMinima)})`;
      }
    }
  }
  const formato = avaliarFormato(ext, f, regras);
  if (porqueVersao && formato.nivel < 0) return recusa(`versao e formato: ${porqueVersao} + ${formato.porque}`);
  if (porqueVersao) return recusa(porqueVersao);
  if (formato.nivel < 0) return recusa(formato.porque, 4);
  const bonus = pedido.original && /original mix|extended mix|extended version|club mix/.test(normalizar(nome)) ? 1 : 0;
  return { serve: true, nivel: formato.nivel, bonus, aproximado, posicaoDaVersao, duracaoConferida };
}
function avaliarFormato(ext, f, regras) {
  const tamanho = Number(f.size ?? 0);
  const duracao = inteiro(f.length);
  let kbps = f.bitRate ? inteiro(f.bitRate) : 0;
  const vbr = Boolean(f.isVariableBitRate);
  if (kbps <= 0 && ext === "mp3" && tamanho > 0 && duracao > 0) {
    const estimado = arredondar(tamanho * 8 / duracao / 1e3);
    kbps = estimado >= 310 ? 320 : estimado >= 250 ? 256 : estimado;
  }
  if (kbps <= 0 && (ext === "m4a" || ext === "aac") && tamanho > 0 && duracao > 0) {
    kbps = arredondar(tamanho * 8 / duracao / 1e3);
  }
  const nivel = (n) => ({ nivel: n, porque: "" });
  const nao = (porque) => ({ nivel: -1, porque });
  switch (ext) {
    case "flac":
      return nivel(0);
    case "wav":
      return nivel(1);
    case "aif":
    case "aiff":
      return regras.aceitarAacAiff ? nivel(2) : nao(`formato ${ext} (use -AceitarAacAiff)`);
    case "mp3":
      if (kbps >= 315) {
        return regras.aceitarMp3320 || regras.aceitarMp3Menor ? nivel(3) : nao(`mp3 ${kbps} kbps (use -AceitarMp3320)`);
      }
      if (kbps >= 256 || vbr && kbps >= 220) {
        return regras.aceitarMp3Menor ? nivel(5) : nao(`mp3 ${kbps} kbps${vbr ? " VBR" : ""} (use -AceitarMp3Menor)`);
      }
      return nao(`mp3 ${kbps} kbps (qualidade baixa)`);
    case "m4a":
    case "aac":
      if (kbps < 250) return nao(`aac ${kbps} kbps (qualidade baixa)`);
      return regras.aceitarAacAiff ? nivel(4) : nao(`formato ${ext} (use -AceitarAacAiff)`);
    default:
      return nao(`formato ${ext}`);
  }
}
const LIMITE_DE_PARECIDOS = 300;
class Diagnostico {
  motivos = new Contador();
  parecidos = [];
  anotar(motivo, score, usuario, arquivo) {
    this.motivos.somar(motivo);
    if (score < 1) return;
    if (this.parecidos.length >= LIMITE_DE_PARECIDOS) {
      const pior = Math.min(...this.parecidos.map((x) => x.score));
      if (score <= pior) return;
      this.parecidos.splice(
        this.parecidos.findLastIndex((x) => x.score === pior),
        1
      );
    }
    const texto2 = `${motivo.padEnd(40)} ${usuario} :: ${arquivo}`;
    this.parecidos.push({ score, motivo, usuario, arquivo, texto: texto2 });
  }
}
function candidatos(pedido, respostas, regras, usuariosRuins, diagnostico) {
  const lista2 = [];
  for (const r of respostas) {
    for (const f of r.files ?? []) {
      if (!f) continue;
      let res;
      try {
        res = avaliarArquivo(pedido, f, regras);
      } catch {
        res = { serve: false, motivo: "nome de arquivo ilegivel", score: 0 };
      }
      if (res === null) continue;
      if (!res.serve) {
        diagnostico?.anotar(res.motivo, res.score, String(r.username ?? ""), String(f.filename ?? ""));
        continue;
      }
      lista2.push({
        usuario: String(r.username ?? ""),
        arquivo: String(f.filename ?? ""),
        tamanho: Number(f.size ?? 0),
        nivel: res.nivel,
        bonus: res.bonus,
        posicaoDaVersao: res.posicaoDaVersao,
        duracaoConferida: res.duracaoConferida,
        aproximado: res.aproximado,
        livre: Boolean(r.hasFreeUploadSlot),
        fila: inteiro(r.queueLength),
        velocidade: Number(r.uploadSpeed ?? 0)
      });
    }
  }
  const sim = (b) => b ? 1 : 0;
  const ruim = (c) => sim(usuariosRuins.total(c.usuario) >= 2);
  lista2.sort((a, b) => {
    const comuns = sim(!!a.aproximado) - sim(!!b.aproximado) || ruim(a) - ruim(b);
    if (comuns) return comuns;
    const preferencia = regras.versoes ? a.posicaoDaVersao - b.posicaoDaVersao || sim(b.duracaoConferida) - sim(a.duracaoConferida) || a.nivel - b.nivel || usuariosRuins.total(a.usuario) - usuariosRuins.total(b.usuario) : a.nivel - b.nivel || usuariosRuins.total(a.usuario) - usuariosRuins.total(b.usuario) || b.bonus - a.bonus;
    return preferencia || sim(b.livre) - sim(a.livre) || a.fila - b.fila || b.velocidade - a.velocidade;
  });
  const vistos = /* @__PURE__ */ new Set();
  return lista2.filter((c) => {
    const u = c.usuario.toLowerCase();
    if (vistos.has(u)) return false;
    vistos.add(u);
    return true;
  });
}
const PREFIXO_DE_FAIXA = new RegExp(`^${ESPACO}*[a-d]?\\p{Nd}{1,4}${ESPACO}*[.\\-_ ]${ESPACO}*`, "iu");
const MIX_ORIGINAL = new RegExp(`${ESPACO}*[([](original mix|extended mix|original)[)\\]]`, "giu");
const COLCHETE_NO_FIM = new RegExp(`${ESPACO}*\\[[^\\]]*\\]${ESPACO}*$`, "u");
function titulosDoArtista(pedido, respostas) {
  const titulos = /* @__PURE__ */ new Map();
  for (const r of respostas) {
    const vistosAqui = /* @__PURE__ */ new Set();
    for (const f of r.files ?? []) {
      if (!f) continue;
      const nomeCompleto = String(f.filename ?? "");
      if (!ehAudio(extensao(nomeCompleto))) continue;
      if (f.length && inteiro(f.length) < 90) continue;
      const partes = nomeCompleto.split(/[\\/]/);
      if (!temArtista(pedido, normalizar(partes.slice(-3).join(" ")))) continue;
      const nome = abrirColchetes(semExtensao(partes.at(-1) ?? "")).replace(PREFIXO_DE_FAIXA, "");
      const trechos = dividirTrechos(nome).filter((t) => !temArtista(pedido, normalizar(t)) && /[a-z]{2}/i.test(t));
      const ultimo = trechos.at(-1);
      if (ultimo === void 0) continue;
      let titulo = aparar(juntarEspacos(ultimo.replace(/_/g, " ")));
      titulo = aparar(titulo.replace(MIX_ORIGINAL, "").replace(COLCHETE_NO_FIM, ""));
      const chave = normalizar(titulo);
      if (!chave || /^[0-9a-f]{6,}$/.test(chave) || chave.length < 2) continue;
      if (vistosAqui.has(chave)) continue;
      vistosAqui.add(chave);
      const item = titulos.get(chave) ?? { titulo, chave, usuarios: 0 };
      item.usuarios++;
      titulos.set(chave, item);
    }
  }
  return [...titulos.values()].sort((a, b) => b.usuarios - a.usuarios || compararTexto(a.titulo, b.titulo));
}
function sugestoesDeTitulo(pedido, titulos, toleraGrafia) {
  const preciso = pedido.tokensBase;
  if (preciso.length === 0) return [];
  const notas = [];
  for (const t of titulos) {
    const lista2 = t.chave.split(" ");
    let acertos = preciso.filter((w) => contemPalavra(w, lista2, toleraGrafia)).length;
    if (acertos === 0 && distancia(preciso.join(" "), t.chave, 3) <= 3) acertos = 0.5;
    if (acertos > 0) {
      const nota = acertos / preciso.length - 0.02 * Math.max(0, lista2.length - preciso.length);
      notas.push({ titulo: t.titulo, nota });
    }
  }
  return notas.sort((a, b) => b.nota - a.nota).slice(0, 5).map((n) => n.titulo);
}
function finalizar(lote, it, status, note = "") {
  it.status = status;
  if (status === "importada" || status === "baixada") it.note = "";
  if (note) it.note = note;
  if (status !== "ja feita") {
    registrarNaMemoria(lote.portas.disco, lote.arquivos.memoria, status, it.key, it.line);
  }
  if (status === "nao encontrada") {
    lote.portas.tela.escrever(`  x  NAO ENCONTRADA: ${it.line}  (${it.note})`, "vermelho");
  } else if (status === "falhou") {
    lote.portas.tela.escrever(`  x  FALHOU: ${it.line}  (${it.note})`, "vermelho");
  }
}
const formatoDe = (c) => FORMATO_POR_NIVEL[c.nivel] ?? "FLAC";
const ESPERA_DO_ARQUIVO_MS = 2 * 6e4;
const chaveDaTransferencia = (usuario, arquivo) => `${usuario}|${arquivo}`.toLowerCase();
async function iniciarDownload(lote, it) {
  const { slskd, tela, relogio } = lote.portas;
  while (it.idx < it.candidatos.length && it.idx < lote.p.Tentativas) {
    const c = it.candidatos[it.idx];
    if (!c) break;
    try {
      await slskd.baixar(c.usuario, c.arquivo, c.tamanho);
      it.atual = c;
      it.started = relogio.agora();
      it.status = "baixando";
      it.remoteQueued = false;
      it.activeAt = null;
      it.concluidoEm = null;
      tela.escrever(`  -> ${it.line}  [${formatoDe(c)} de ${c.usuario}, tentativa ${it.idx + 1}]`, "cianoEscuro");
      return;
    } catch (e) {
      const motivo = e.message;
      tela.escrever(`     x nao enfileirou em ${c.usuario}: ${motivo}`, "amareloEscuro");
      lote.emitir({
        type: "item.attemptFailed",
        key: it.key,
        user: c.usuario,
        attempt: it.idx + 1,
        reason: `nao enfileirou: ${motivo}`
      });
      it.idx++;
    }
  }
  finalizar(lote, it, "falhou", it.note || "nenhum usuario aceitou");
}
async function proximoCandidato(lote, it, porque) {
  lote.portas.tela.escrever(`     x ${it.line}: ${porque}`, "amareloEscuro");
  lote.emitir({
    type: "item.attemptFailed",
    key: it.key,
    user: it.atual?.usuario ?? null,
    attempt: it.idx + 1,
    reason: porque
  });
  if (it.atual) lote.usuariosRuins.somar(it.atual.usuario);
  it.note = porque;
  it.idx++;
  await iniciarDownload(lote, it);
}
async function todasAsTransferencias(lote) {
  const mapa = /* @__PURE__ */ new Map();
  for (const u of await lote.portas.slskd.transferencias()) {
    for (const d of u.directories ?? []) {
      for (const f of d.files ?? []) {
        const chave = chaveDaTransferencia(u.username ?? "", f.filename ?? "");
        const antes = mapa.get(chave);
        if (!antes || (f.requestedAt ?? "") > (antes.requestedAt ?? "")) mapa.set(chave, f);
      }
    }
  }
  return mapa;
}
async function cancelar(lote, c, t) {
  if (t?.id) await lote.portas.slskd.cancelarTransferencia(c.usuario, t.id).catch(() => void 0);
}
function acharArquivoBaixado(lote, c, desde) {
  const { disco } = lote.portas;
  const pasta = lote.caminhos.downloads;
  const [remota, nome] = [c.arquivo.split(/[\\/]/).at(-2), nomeDoArquivo(c.arquivo)];
  if (remota && remota !== ".." && remota !== "." && nome !== "..") {
    const direto = join(pasta, remota, nome);
    if (disco.existe(direto)) return direto;
  }
  const inicio = semExtensao(nome);
  const semInvalidos = inicio.replace(/[<>:"|?*]/g, "_");
  const ext = extensao(nome).toLowerCase();
  const achados = disco.arquivos(pasta).filter((f) => {
    const base = semExtensao(f.nome);
    return extensao(f.nome).toLowerCase() === ext && (base.startsWith(inicio) || base.startsWith(semInvalidos)) && f.modificadoEm >= desde - 6e4;
  }).sort((a, b) => b.modificadoEm - a.modificadoEm);
  return achados[0]?.caminho ?? null;
}
async function acompanharDownloads(lote) {
  const ativos = lote.itens.filter((i) => i.status === "baixando");
  if (ativos.length === 0) return;
  const { p, portas } = lote;
  const transferencias = await todasAsTransferencias(lote);
  for (const it of ativos) {
    const c = it.atual;
    if (!c) continue;
    const t = transferencias.get(chaveDaTransferencia(c.usuario, c.arquivo));
    const estado = t?.state ?? "";
    it.remoteQueued = /queued/i.test(estado) && /remotely/i.test(estado);
    if (it.activeAt === null && /initializing|inprogress/i.test(estado)) it.activeAt = portas.relogio.agora();
    const minutos = (portas.relogio.agora() - it.started) / 6e4;
    const ativaDemais = it.activeAt !== null && (portas.relogio.agora() - it.activeAt) / 6e4 > p.DownloadMaxMin;
    const ultimo = it.idx + 1 >= Math.min(it.candidatos.length, p.Tentativas);
    if (/succeeded/i.test(estado)) {
      const arquivo = acharArquivoBaixado(lote, c, it.started);
      const inteiro2 = arquivo !== null && (t?.size === void 0 || portas.disco.tamanho(arquivo) === t.size);
      if (!inteiro2) {
        it.concluidoEm ??= portas.relogio.agora();
        if (portas.relogio.agora() - it.concluidoEm < ESPERA_DO_ARQUIVO_MS) continue;
        finalizar(lote, it, "baixada", `baixou, mas o arquivo nao foi localizado em ${lote.caminhos.downloads}`);
        continue;
      }
      it.local = arquivo;
      portas.tela.escrever(`  OK BAIXADA: ${it.line}`, "verde");
      if (p.SemBeets) finalizar(lote, it, "baixada");
      else it.status = "importar";
    } else if (/errored|rejected|timedout|cancelled|aborted|failed/i.test(estado)) {
      await cancelar(lote, c, t);
      await proximoCandidato(lote, it, `${c.usuario}: ${estado}`);
    } else if (!t && minutos > 1) {
      await proximoCandidato(lote, it, `transferencia sumiu da fila (${c.usuario})`);
    } else if (/queued/i.test(estado) && minutos > (ultimo ? p.FilaUltimoMin : p.FilaMaxMin)) {
      await cancelar(lote, c, t);
      await proximoCandidato(lote, it, `fila longa em ${c.usuario} (>${arredondar(minutos)} min)`);
    } else if (ativaDemais || it.activeAt === null && !/queued/i.test(estado) && minutos > p.DownloadMaxMin) {
      await cancelar(lote, c, t);
      await proximoCandidato(lote, it, `tempo esgotado em ${c.usuario} (>${p.DownloadMaxMin} min)`);
    }
  }
}
const STATUS_FINAIS = [
  "importada",
  "baixada",
  "baixada (beets falhou)",
  "nao encontrada",
  "falhou",
  "ja na biblioteca",
  "ja feita"
];
const ehFinal = (s) => STATUS_FINAIS.includes(s);
function novoItem(line, key, pedido, etapas) {
  return {
    line,
    key,
    pedido,
    original: null,
    status: "pendente",
    etapas,
    etapa: 0,
    searchId: "",
    searchStart: 0,
    searchIsArtist: false,
    firstSearchAt: null,
    notBefore: null,
    respostas: 0,
    diagnostico: new Diagnostico(),
    candidatos: [],
    idx: 0,
    atual: null,
    started: 0,
    activeAt: null,
    concluidoEm: null,
    remoteQueued: false,
    note: "",
    local: "",
    via: "",
    searchLine: "",
    corrected: "",
    catNote: "",
    fora: false,
    skipped: 0,
    retried: false,
    pauseReset: false,
    lostOnce: false,
    invalidQuery: false,
    runAt: null,
    stopAt: null,
    refetched: false,
    assinatura: ""
  };
}
function etapaAtual(it) {
  const etapa = it.etapas[it.etapa];
  if (!etapa) throw new Error(`faixa sem etapa de busca: ${it.line}`);
  return etapa;
}
const contar = (itens, ...status) => itens.filter((i) => status.includes(i.status)).length;
class Andamento {
  constructor(lote, buscador, puladas) {
    this.lote = lote;
    this.buscador = buscador;
    this.puladas = puladas;
    this.inicio = lote.portas.relogio.agora();
  }
  lote;
  buscador;
  puladas;
  janelaCheia = false;
  ultimoProgresso = 0;
  inicio;
  get minutosDeExecucao() {
    return (this.lote.portas.relogio.agora() - this.inicio) / 6e4;
  }
  contadores() {
    const { itens } = this.lote;
    const done = itens.filter((i) => ehFinal(i.status)).length;
    const feitas = done - this.puladas;
    const pausa = this.buscador.pausadasAte;
    return {
      done,
      total: itens.length,
      searching: contar(itens, "buscando", "verificar"),
      downloading: contar(itens, "baixando"),
      remoteQueued: itens.filter((i) => i.status === "baixando" && i.remoteQueued).length,
      waiting: contar(itens, "pendente", "pronta"),
      beets: contar(itens, "importar", "importando"),
      ok: contar(itens, "importada", "baixada"),
      notFound: contar(itens, "nao encontrada"),
      failed: contar(itens, "falhou", "baixada (beets falhou)"),
      etaMin: feitas >= 3 ? arredondar(this.minutosDeExecucao / feitas * (itens.length - done)) : null,
      searchesPausedUntil: pausa === null ? null : carimboComFuso(pausa),
      searchWindowFull: this.buscador.janelaCheia
    };
  }
  mostrar() {
    const p = this.contadores();
    const { tela, relogio } = this.lote.portas;
    const fila = p.remoteQueued ? ` (${p.remoteQueued} na fila de outros usuarios)` : "";
    const eta = p.etaMin === null ? "" : ` | faltam ~${p.etaMin} min`;
    tela.escrever(
      `[${horaMinuto(relogio.agora())}] ${p.done}/${p.total} concluidas | buscando ${p.searching} | baixando ${p.downloading}${fila} | aguardando ${p.waiting} | beets ${p.beets} | ok ${p.ok} | nao achadas ${p.notFound} | falhas ${p.failed}${eta}`,
      "ciano"
    );
    const pausa = this.buscador.pausadasAte;
    if (pausa !== null) {
      tela.escrever(
        `         buscas pausadas ate ${horaMinuto(pausa)} (protecao contra bloqueio do servidor)`,
        "amarelo"
      );
    } else if (this.buscador.janelaCheia) {
      tela.escrever(
        `         limite de ${this.lote.p.BuscasPorJanela} buscas por 220 s atingido; aguardando`,
        "cinzaEscuro"
      );
    }
  }
  /** Compara cada faixa com o último publicado e emite só o que mudou. */
  publicarFaixas() {
    const { lote } = this;
    for (const it of lote.itens) {
      const atual = it.atual;
      const assinatura = `${it.status}|${it.etapa}|${it.idx}|${it.remoteQueued}|${atual?.usuario ?? ""}`;
      if (it.assinatura === assinatura) continue;
      it.assinatura = assinatura;
      const status = it.status;
      if (ehFinal(status)) {
        lote.emitir({
          type: "item.final",
          key: it.key,
          line: it.line,
          status,
          note: it.note,
          via: it.via,
          local: it.local ? caminhoRelativo(lote.caminhos.raiz, it.local) : null,
          user: atual?.usuario ?? null,
          format: atual ? formatoDe(atual) : null
        });
        continue;
      }
      const etapa = it.etapas[it.etapa];
      lote.emitir({
        type: "item.status",
        key: it.key,
        line: it.line,
        status,
        ...it.searchLine ? { searchLine: it.searchLine } : {},
        ...(status === "pendente" || status === "buscando") && etapa ? { search: { kind: etapa.tipo, query: etapa.busca, stage: it.etapa + 1, stages: it.etapas.length } } : {},
        ...status === "pronta" ? { candidates: it.candidatos.length } : {},
        ...atual && status === "baixando" ? { user: atual.usuario, format: formatoDe(atual), attempt: it.idx + 1, remoteQueued: it.remoteQueued } : {}
      });
    }
  }
  /** O aviso de limite de buscas (só na mudança) e o progresso periódico, para o app. */
  publicarProgresso() {
    const agora = this.lote.portas.relogio.agora();
    const cheia = this.buscador.janelaCheiaAgora;
    if (cheia !== this.janelaCheia) {
      this.janelaCheia = cheia;
      this.lote.emitir({
        type: "search.windowFull",
        full: cheia,
        limit: this.lote.p.BuscasPorJanela,
        windowSeconds: 220
      });
    }
    if (agora - this.ultimoProgresso >= 5e3) {
      this.ultimoProgresso = agora;
      this.lote.emitir({ type: "progress", ...this.contadores() });
    }
  }
}
const NOME_DA_REGRA = { versao: "versao", formato: "formato", "versao-e-formato": "versao e formato" };
function registrarDiagnostico(lote, it, titulos) {
  const { regras, portas } = lote;
  const pedido = it.pedido;
  const linhas = [
    "",
    `### ${it.line}`,
    `    buscas: ${it.etapas.map((e) => e.tipo === "artist" ? `[artista] ${e.busca}` : e.busca).join(" | ")}`
  ];
  if (it.skipped) linhas.push(`    (${it.skipped} busca(s) pulada(s): a busca so pelo artista ja veio completa)`);
  if (it.corrected) linhas.push(`    ${it.corrected}`);
  if (it.catNote) linhas.push(`    catalogo: ${it.catNote}`);
  if (pedido.remixer) linhas.push("    (o artista da linha e o remixer: o artista original foi aceito livremente)");
  const comDuracao = regras.versoes !== null && pedido.duracao > 0;
  if (comDuracao) linhas.push(`    duracao pedida: ${formatarDuracao(pedido.duracao)}`);
  const motivos = it.diagnostico.motivos.emOrdem();
  const regra = recusadaPela(it.diagnostico.motivos.chaves());
  if (regra) linhas.push(`    recusada pela regra: ${NOME_DA_REGRA[regra]}`);
  if (motivos.length) linhas.push(`    motivos: ${motivos.map((m) => `${m.chave} x${m.total}`).join("; ")}`);
  const parecidos = [...it.diagnostico.parecidos].sort((a, b) => b.score - a.score).slice(0, 10);
  if (parecidos.length) linhas.push("    arquivos mais parecidos:", ...parecidos.map((d) => `      ${d.texto}`));
  else linhas.push("    nenhum arquivo com o titulo ou o artista apareceu");
  let sugestoes = [];
  if (titulos !== null) {
    if (titulos.length) {
      sugestoes = sugestoesDeTitulo(pedido, titulos, regras.toleraGrafia);
      if (sugestoes.length) linhas.push(`    talvez seja: ${sugestoes.join(" | ")}`);
      const amostra = titulos.slice(0, 40).map((t) => t.usuarios > 1 ? `${t.titulo} (${t.usuarios})` : t.titulo);
      linhas.push(
        `    catalogo de '${pedido.artista}' no Soulseek (${titulos.length} titulos, os mais compartilhados primeiro): ` + amostra.join(" | ") + (titulos.length > 40 ? " | ..." : "")
      );
    } else {
      linhas.push(`    a busca so por '${pedido.artista}' nao achou nenhuma faixa desse artista`);
    }
  }
  try {
    anexarLinhas(portas.disco, lote.arquivos.diagnostico, linhas);
  } catch {
    return;
  }
  lote.emitir({
    type: "item.diagnostic",
    key: it.key,
    line: it.line,
    searches: it.etapas.map((e) => ({ kind: e.tipo, query: e.busca })),
    skipped: it.skipped,
    corrected: it.corrected,
    catalog: it.catNote,
    remixer: pedido.remixer,
    responses: it.respostas,
    reasons: Object.fromEntries(motivos.map((m) => [m.chave, m.total])),
    closest: parecidos.map((d) => ({ reason: d.motivo, user: d.usuario, file: d.arquivo, score: d.score })),
    suggestions: sugestoes,
    artistSearched: titulos !== null,
    artistCatalog: (titulos ?? []).slice(0, 100).map((t) => ({ title: t.titulo, users: t.usuarios })),
    artistCatalogTotal: (titulos ?? []).length,
    ...regra ? { rejectedBy: regra } : {},
    ...comDuracao ? { duration: pedido.duracao } : {}
  });
}
const JANELA_MS = 22e4;
const LIMITE_DE_VAZIAS = 6;
const RESPOSTAS_DO_ARTISTA = 300;
class Buscador {
  constructor(lote) {
    this.lote = lote;
  }
  lote;
  artistas = /* @__PURE__ */ new Map();
  buscas = [];
  pausaAte = 0;
  vaziasSeguidas = 0;
  /** última vez que ALGUMA busca voltou com respostas (= servidor respondendo) */
  ultimaComRespostas = 0;
  canario = null;
  melhorBusca = "";
  melhorTotal = 0;
  ultimaBusca = 0;
  get agora() {
    return this.lote.portas.relogio.agora();
  }
  get temCanario() {
    return this.canario !== null;
  }
  /** até quando as buscas estão pausadas, ou null */
  get pausadasAte() {
    return this.agora < this.pausaAte ? this.pausaAte : null;
  }
  get janelaCheia() {
    return this.buscas.length >= this.lote.p.BuscasPorJanela;
  }
  /** como `janelaCheia`, mas sem contar a pausa nem as buscas que já saíram da janela (o aviso ao app) */
  get janelaCheiaAgora() {
    const agora = this.agora;
    if (agora < this.pausaAte || this.canario) return false;
    return this.buscas.filter((t) => agora - t <= JANELA_MS).length >= this.lote.p.BuscasPorJanela;
  }
  temOrcamento() {
    const agora = this.agora;
    if (agora < this.pausaAte || this.canario) return false;
    this.buscas = this.buscas.filter((t) => agora - t <= JANELA_MS);
    return this.buscas.length < this.lote.p.BuscasPorJanela;
  }
  redundante(it, etapa) {
    const artista = it.pedido.artistaBusca;
    if (etapa.tipo !== "q" || !artista) return false;
    const c = this.artistas.get(it.pedido.chaveArtista);
    if (!c || c.estado !== "pronto" || !c.completa) return false;
    return etapa.busca.toLowerCase().includes(artista.toLowerCase());
  }
  corpo(id, busca, limiteMs, respostas, arquivos) {
    return {
      id,
      searchText: busca,
      filterResponses: true,
      minimumResponseFileCount: 1,
      fileLimit: arquivos,
      searchTimeout: limiteMs,
      responseLimit: respostas
    };
  }
  async iniciar(it) {
    const etapa = etapaAtual(it);
    const id = this.lote.portas.novoId();
    const doArtista = etapa.tipo === "artist";
    if (!buscaValida(etapa.busca)) {
      await this.ignorarInvalida(it, etapa, "nenhum termo com mais de 1 caractere");
      return;
    }
    const corpo = this.corpo(
      id,
      etapa.busca,
      doArtista ? 25e3 : 15e3,
      doArtista ? RESPOSTAS_DO_ARTISTA : 100,
      1e4
    );
    try {
      await this.lote.portas.slskd.criarBusca(corpo);
    } catch (e) {
      if (e instanceof ErroDoSlskd && e.status === 400) {
        await this.ignorarInvalida(it, etapa, "o slskd recusou a busca (HTTP 400)");
        return;
      }
      throw e;
    }
    const agora = this.agora;
    this.buscas.push(agora);
    it.searchId = id;
    it.searchStart = agora;
    it.status = "buscando";
    it.searchIsArtist = doArtista;
    it.runAt = null;
    it.stopAt = null;
    it.refetched = false;
    it.firstSearchAt ??= agora;
    if (doArtista) {
      this.artistas.set(it.pedido.chaveArtista, {
        estado: "buscando",
        respostas: [],
        titulos: [],
        completa: false
      });
    }
    this.ultimaBusca = this.agora;
  }
  /**
   * Consulta que o slskd não aceita: pula a etapa (sem gastar o limite de buscas). Se era a busca do artista, o
   * cache fica "pronto e vazio" para as outras faixas dele não tentarem de novo.
   */
  async ignorarInvalida(it, etapa, porque) {
    this.lote.portas.tela.escrever(`  -  busca ignorada ('${etapa.busca}'): ${porque}`, "amareloEscuro");
    this.lote.emitir({
      type: "warning",
      code: "search_invalid",
      message: `busca ignorada: ${etapa.busca} (${porque})`
    });
    it.invalidQuery = true;
    if (etapa.tipo === "artist") {
      this.artistas.set(it.pedido.chaveArtista, { estado: "pronto", respostas: [], titulos: null, completa: false });
    }
    await this.processarRespostas(it, []);
  }
  /** A próxima faixa pendente que pode andar agora. As que o cache do artista resolve são resolvidas aqui. */
  async proximaPendente() {
    const agora = this.agora;
    for (const it of this.lote.itens) {
      if (it.status !== "pendente") continue;
      if (it.notBefore !== null && it.notBefore > agora) continue;
      const etapa = etapaAtual(it);
      if (etapa.tipo === "artist") {
        const c = this.artistas.get(it.pedido.chaveArtista);
        if (c?.estado === "pronto") {
          await this.processarRespostas(it, c.respostas);
          continue;
        }
        if (c?.estado === "buscando") continue;
      } else if (this.redundante(it, etapa)) {
        await this.processarRespostas(it, []);
        continue;
      }
      return it;
    }
    return null;
  }
  /**
   * Acompanha uma busca até ela TERMINAR e devolve as respostas (null = ainda não terminou). O slskd só grava as
   * respostas quando a busca termina: passado o tempo, ela é PARADA (o que a conclui e preserva o que chegou).
   */
  async respostasQuandoTerminar(id, enviada, segundos, st) {
    const { slskd } = this.lote.portas;
    const agora = this.agora;
    const s = await slskd.busca(id);
    const estado = String(s.state ?? "");
    if (!s.isComplete && !/completed/i.test(estado)) {
      if (!/inprogress/i.test(estado)) {
        if (agora - enviada < 18e4) return null;
      } else st.runAt ??= agora;
      const rodando = agora - (st.runAt ?? enviada);
      if (st.stopAt === null) {
        if (rodando < segundos * 1e3) return null;
        await slskd.pararBusca(id).catch(() => void 0);
        st.stopAt = agora;
        return null;
      }
      if (agora - st.stopAt < 2e4) return null;
    }
    const respostas = await slskd.respostas(id);
    if (respostas.length === 0 && (s.responseCount ?? 0) > 0 && !st.refetched) {
      st.refetched = true;
      return null;
    }
    return respostas;
  }
  async acompanhar(it) {
    const idade = this.agora - it.searchStart;
    let respostas;
    try {
      const lidas = await this.respostasQuandoTerminar(it.searchId, it.searchStart, it.searchIsArtist ? 30 : 20, it);
      if (lidas === null) return;
      respostas = lidas;
    } catch (e) {
      if (e instanceof ErroDoSlskd && e.status === 404) {
        if (it.searchIsArtist) this.artistas.delete(it.pedido.chaveArtista);
        if (!it.lostOnce) {
          it.lostOnce = true;
          it.status = "pendente";
          return;
        }
      } else if (idade < 24e4) throw e;
      respostas = [];
    }
    await this.lote.portas.slskd.apagarBusca(it.searchId).catch(() => void 0);
    if (it.searchIsArtist) {
      let arquivos = 0;
      let maior = 0;
      for (const r of respostas) {
        const n = r.files?.length ?? 0;
        arquivos += n;
        maior = Math.max(maior, n);
      }
      const completa = respostas.length > 0 && respostas.length < RESPOSTAS_DO_ARTISTA * 0.9 && arquivos < 9e3 && maior < 100;
      this.artistas.set(it.pedido.chaveArtista, { estado: "pronto", respostas, titulos: null, completa });
    }
    if (respostas.length > 0) {
      this.vaziasSeguidas = 0;
      this.ultimaComRespostas = this.agora;
      if (respostas.length > this.melhorTotal) {
        this.melhorTotal = respostas.length;
        this.melhorBusca = etapaAtual(it).busca;
      }
    } else {
      this.vaziasSeguidas++;
      if (this.vaziasSeguidas >= LIMITE_DE_VAZIAS && !this.canario && this.agora >= this.pausaAte) {
        await this.iniciarCanario();
      }
    }
    await this.processarRespostas(it, respostas);
  }
  async iniciarCanario() {
    const busca = this.melhorBusca && this.melhorTotal >= 20 ? this.melhorBusca : "daft punk";
    const id = this.lote.portas.novoId();
    try {
      await this.lote.portas.slskd.criarBusca(this.corpo(id, busca, 1e4, 20, 500));
    } catch {
      this.vaziasSeguidas = 0;
      return;
    }
    const agora = this.agora;
    this.buscas.push(agora);
    this.canario = { id, start: agora, busca, runAt: null, stopAt: null, refetched: false };
    this.lote.portas.tela.escrever(
      `  ?  buscas sem resposta: conferindo se o servidor do Soulseek bloqueou (busca de teste: '${busca}')...`,
      "amareloEscuro"
    );
    this.lote.emitir({ type: "search.check", phase: "start", query: busca });
  }
  async acompanharCanario() {
    const c = this.canario;
    if (!c) return;
    const idade = this.agora - c.start;
    let n;
    try {
      const respostas = await this.respostasQuandoTerminar(c.id, c.start, 12, c);
      if (respostas === null) return;
      n = respostas.length;
    } catch (e) {
      if (e instanceof ErroDoSlskd && e.status !== 404 && idade < 24e4) throw e;
      n = 0;
    }
    await this.lote.portas.slskd.apagarBusca(c.id).catch(() => void 0);
    this.canario = null;
    this.vaziasSeguidas = 0;
    const { lote } = this;
    const esperando = lote.itens.filter((i) => i.status === "verificar");
    if (n > 0) {
      this.ultimaComRespostas = this.agora;
      lote.portas.tela.escrever(
        `     servidor respondendo normalmente (${n} respostas no teste): as buscas vazias eram faixas que ninguem compartilha. Sem pausa.`,
        "cinzaEscuro"
      );
      lote.emitir({ type: "search.check", phase: "end", query: c.busca, responses: n, blocked: false });
      for (const it of esperando) this.naoEncontrada(it);
      return;
    }
    const minutos = lote.p.PausaBloqueioMin;
    this.pausaAte = this.agora + minutos * 6e4;
    lote.portas.tela.escrever(
      `  !! busca de teste tambem sem resposta: o servidor do Soulseek limitou as buscas. Pausando buscas por ${minutos} min (downloads continuam).`,
      "amarelo"
    );
    lote.emitir({ type: "search.check", phase: "end", query: c.busca, responses: 0, blocked: true });
    lote.emitir({ type: "search.paused", until: carimboComFuso(this.pausaAte), minutes: minutos, reason: "bloqueio" });
    for (const it of esperando) {
      it.retried = true;
      it.pauseReset = true;
      it.etapa = 0;
      it.status = "pendente";
      it.notBefore = this.pausaAte;
      it.firstSearchAt = null;
    }
    for (const it of lote.itens) {
      if (it.status === "pendente" && it.respostas === 0 && !it.pauseReset) {
        it.pauseReset = true;
        it.etapa = 0;
        it.notBefore = this.pausaAte;
      }
      const cache = this.artistas.get(it.pedido.chaveArtista);
      if (cache?.estado === "pronto" && cache.respostas.length === 0) this.artistas.delete(it.pedido.chaveArtista);
    }
  }
  async processarRespostas(it, respostas) {
    const { regras, usuariosRuins } = this.lote;
    it.respostas += respostas.length;
    let lista2 = candidatos(it.pedido, respostas, regras, usuariosRuins, it.diagnostico);
    let usouOriginal = false;
    if (lista2.length === 0 && it.original && respostas.length > 0) {
      lista2 = candidatos(it.original, respostas, regras, usuariosRuins, null);
      usouOriginal = lista2.length > 0;
    }
    const primeiro = lista2[0];
    if (primeiro) {
      it.candidatos = lista2;
      it.idx = 0;
      it.status = "pronta";
      const via = [];
      if (usouOriginal) via.push("titulo original da lista (a correcao do catalogo nao achou)");
      else if (it.corrected) via.push(it.corrected);
      if (etapaAtual(it).tipo === "artist") via.push("busca pelo artista");
      if (primeiro.aproximado) via.push(`titulo aproximado: '${primeiro.aproximado}'`);
      it.via = via.join("; ");
      return;
    }
    let proxima = it.etapa + 1;
    for (let etapa = it.etapas[proxima]; etapa && this.redundante(it, etapa); etapa = it.etapas[proxima]) {
      it.skipped++;
      proxima++;
    }
    if (proxima < it.etapas.length) {
      it.etapa = proxima;
      it.status = "pendente";
      return;
    }
    if (it.respostas === 0 && !it.invalidQuery && !it.retried && it.firstSearchAt !== null && this.ultimaComRespostas < it.firstSearchAt) {
      it.status = "verificar";
      if (!this.canario) await this.iniciarCanario();
      return;
    }
    this.naoEncontrada(it);
  }
  naoEncontrada(it) {
    const { motivos } = it.diagnostico;
    const soFormato = it.diagnostico.parecidos.filter((d) => d.score >= 4).length;
    const regra = recusadaPela(motivos.chaves());
    const pelaRegra = motivos.chaves().reduce((n, chave) => n + (regraDoMotivo(chave) ? motivos.total(chave) : 0), 0);
    let porque;
    if (it.respostas === 0 && it.invalidQuery) {
      porque = "0 respostas (o slskd recusou algumas buscas: nome curto demais)";
    } else if (it.respostas === 0) porque = "ninguem tem (0 respostas)";
    else if (regra === "versao") {
      porque = `existe, mas so em versao recusada (${pelaRegra} arquivo(s)) - veja o diagnostico`;
    } else if (regra === "versao-e-formato") {
      porque = `existe, mas nenhum arquivo cumpre a versao e o formato juntos (${pelaRegra} arquivo(s)) - veja o diagnostico`;
    } else if (soFormato > 0) {
      porque = `existe, mas so em formato/qualidade recusados (${soFormato} arquivo(s)) - veja o diagnostico`;
    } else porque = `${it.respostas} respostas, nenhuma compativel`;
    if (it.catNote) porque += ` | ${it.catNote}`;
    finalizar(this.lote, it, "nao encontrada", porque);
    registrarDiagnostico(this.lote, it, this.titulosAchados(it));
  }
  titulosAchados(it) {
    const cache = this.artistas.get(it.pedido.chaveArtista);
    if (cache?.estado !== "pronto") return null;
    cache.titulos ??= titulosDoArtista(it.pedido, cache.respostas);
    return cache.titulos;
  }
}
function escaparLucene(s) {
  return s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, "\\$1");
}
const objeto = (v) => typeof v === "object" && v !== null ? v : null;
const lista = (v) => Array.isArray(v) ? v : v === void 0 || v === null ? [] : [v];
const texto = (v) => typeof v === "string" ? v : v === void 0 || v === null ? "" : String(v);
function lerGravacoes(resposta) {
  const saida = [];
  for (const r of lista(objeto(resposta)?.recordings)) {
    const gravacao = objeto(r);
    const titulo = texto(gravacao?.title);
    if (!gravacao || !titulo) continue;
    const artista = lista(gravacao["artist-credit"]).map((c) => `${texto(objeto(c)?.name)}${texto(objeto(c)?.joinphrase)}`).join("");
    saida.push({ artista, titulo });
  }
  return saida;
}
const SUFIXO_DE_VERSAO = new RegExp(
  `[\\t\\n\\v\\f\\r\\x85\\p{Z}]+-[\\t\\n\\v\\f\\r\\x85\\p{Z}]+.*${INICIO_DE_PALAVRA}(mix|remix|edit|version|rework|vip|dub|remaster(ed)?)${FIM_DE_PALAVRA}.*$`,
  "iu"
);
function tituloBase(titulo) {
  return aparar(juntarEspacos(semParenteses(titulo).replace(SUFIXO_DE_VERSAO, "")));
}
function acharNoCatalogo(pedido, gravacoes, toleraGrafia) {
  const quero = normalizar(pedido.base);
  let exato = null;
  const maiores = /* @__PURE__ */ new Map();
  const aproximados = /* @__PURE__ */ new Map();
  const parciais = /* @__PURE__ */ new Map();
  const tolera = !toleraGrafia ? 0 : quero.length >= 6 ? 2 : quero.length >= 4 ? 1 : 0;
  for (const gravacao of gravacoes) {
    const base = tituloBase(gravacao.titulo);
    const n = normalizar(base);
    if (!n) continue;
    if (n === quero) {
      exato = base;
      break;
    }
    if (temTitulo(pedido.tokensBase, n, toleraGrafia)) {
      const extra = n.split(" ").filter((w) => !palavraConhecida(pedido, w, toleraGrafia)).length;
      if (extra === 0) {
        exato ||= base;
        continue;
      }
      const item = maiores.get(n) ?? { base, extra, distancia: 0, vezes: 0 };
      item.vezes++;
      maiores.set(n, item);
      continue;
    }
    if (tolera > 0 && n[0] === quero[0] && Math.abs(n.length - quero.length) <= tolera) {
      const d = distancia(quero, n, tolera);
      if (d <= tolera) {
        const item = aproximados.get(n) ?? { base, extra: 0, distancia: d, vezes: 0 };
        item.vezes++;
        aproximados.set(n, item);
        continue;
      }
    }
    if (parciais.size < 20) {
      const palavrasDoTitulo = n.split(" ");
      if (pedido.tokensBase.some((t) => t.length >= 3 && contemPalavra(t, palavrasDoTitulo, toleraGrafia))) {
        parciais.set(n, base);
      }
    }
  }
  if (exato) return { tipo: normalizar(exato) === quero ? "exato" : "grafia", base: exato, sugestoes: [] };
  const [maior] = maiores.values();
  const [aproximado] = aproximados.values();
  if (maiores.size === 1 && aproximados.size === 0 && maior) {
    return { tipo: "completado", base: maior.base, sugestoes: [] };
  }
  if (maiores.size === 0 && aproximados.size === 1 && aproximado) {
    return { tipo: "grafia", base: aproximado.base, sugestoes: [] };
  }
  const proximos = [
    ...[...aproximados.values()].sort((a, b) => a.distancia - b.distancia),
    ...[...maiores.values()].sort((a, b) => a.extra - b.extra || b.vezes - a.vezes)
  ].map((p) => p.base);
  const sugestoes = semRepetidas([...proximos, ...[...parciais.values()].sort(compararTexto)]).slice(0, 5);
  return { tipo: "fora", base: "", sugestoes };
}
const VALIDADE_MS = 7 * 24 * 60 * 6e4;
class Catalogo {
  constructor(lote) {
    this.lote = lote;
  }
  lote;
  memoria = /* @__PURE__ */ new Map();
  /** artista → total de gravações com esse nome no MusicBrainz */
  totais = /* @__PURE__ */ new Map();
  async consultar(consulta, limite, inicio = 0) {
    return this.lote.portas.musicBrainz.gravacoes(consulta, limite, inicio);
  }
  doCache(arquivo, chave) {
    const { disco, relogio } = this.lote.portas;
    const quando = disco.modificadoEm(arquivo);
    if (quando === null || relogio.agora() - quando >= VALIDADE_MS) return null;
    let total = 0;
    const faixas = [];
    for (const linha of lerLinhas(disco, arquivo) ?? []) {
      const [a = "", ...resto] = linha.split("	");
      if (a === "#total") total = Number(resto[0]) || 0;
      else if (resto.length) faixas.push({ artista: a, titulo: resto.join("	") });
    }
    this.totais.set(chave, Math.max(total, faixas.length));
    return faixas;
  }
  /** Faixas do artista (até 300 gravações, sem repetir título). null = não deu para consultar. */
  async faixasDoArtista(artista) {
    const chave = normalizar(artista);
    if (!chave) return null;
    const lembrada = this.memoria.get(chave);
    if (lembrada !== void 0) return lembrada;
    const { disco, musicBrainz } = this.lote.portas;
    const pasta = this.lote.arquivos.cacheDoCatalogo;
    const nomeSeguro = chave.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "");
    const arquivo = join(pasta, `${nomeSeguro}.tsv`);
    let faixas = this.doCache(arquivo, chave);
    if (faixas === null) {
      const acumuladas = [];
      const vistas = /* @__PURE__ */ new Set();
      let falhou = false;
      let total = 0;
      const nomes = RE_FORA_DO_ASCII.test(artista) ? [artista, chave] : [artista];
      for (const nome of nomes) {
        for (let inicio = 0; inicio < 300; inicio += 100) {
          const r = await this.consultar(`artistname:"${escaparLucene(nome)}"`, 100, inicio);
          if (r === null) {
            falhou = true;
            if (inicio === 0 && acumuladas.length === 0 && !musicBrainz.disponivel()) {
              this.memoria.set(chave, null);
              return null;
            }
            break;
          }
          const { count, recordings } = r;
          total = Math.max(total, count ?? 0);
          for (const g of lerGravacoes(r)) {
            const k = `${normalizar(g.artista)}	${normalizar(g.titulo)}`;
            if (!vistas.has(k)) {
              vistas.add(k);
              acumuladas.push(g);
            }
          }
          if ((recordings?.length ?? 0) < 100 || inicio + 100 >= (count ?? 0)) break;
        }
        if (acumuladas.length > 0) break;
      }
      faixas = acumuladas;
      this.totais.set(chave, Math.max(total, faixas.length));
      if (!falhou || faixas.length > 0) {
        try {
          disco.criarPasta(pasta);
          gravarLinhas(disco, arquivo, [
            `#total	${this.totais.get(chave) ?? 0}`,
            ...faixas.map((g) => `${g.artista}	${g.titulo}`)
          ]);
        } catch {
        }
      }
    }
    this.memoria.set(chave, faixas);
    return faixas;
  }
  /** Busca direta "artista + título": pega faixas fora das 300 do artista, e erros de grafia. */
  async direta(pedido) {
    const saida = lerGravacoes(
      await this.consultar(
        `recording:"${escaparLucene(pedido.base)}" AND artistname:"${escaparLucene(pedido.artista)}"`,
        25
      )
    );
    const termos = (texto2) => texto2.toLowerCase().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    const titulo = termos(pedido.base).map((w) => w.length >= 4 ? `${escaparLucene(w)}~` : escaparLucene(w)).join(" ");
    const artista = termos(pedido.artista).map(escaparLucene).join(" ");
    if (titulo && artista) {
      saida.push(...lerGravacoes(await this.consultar(`recording:(${titulo}) AND artist:(${artista})`, 25)));
    }
    return saida;
  }
}
function trocarTitulo(it, base, semBuscaArtista, faixas) {
  const i = it.line.indexOf(" - ");
  const artista = i > 0 ? it.line.slice(0, i) : it.pedido.artista;
  const linha = `${artista} - ${base}${it.pedido.mix ? ` (${it.pedido.mix})` : ""}`;
  const original = it.pedido;
  it.searchLine = linha;
  it.pedido = { ...interpretarLinha(linha), duracao: original.duracao };
  it.original = original;
  it.etapas = montarEtapas(it.pedido, faixas, semBuscaArtista);
  const jaTem = new Set(it.etapas.map((e) => e.busca.toLowerCase()));
  for (const busca of original.buscas) {
    if (!jaTem.has(busca.toLowerCase())) it.etapas.push({ tipo: "q", busca });
  }
}
async function conferirNoCatalogo(lote, o) {
  const aConferir = lote.itens.filter(
    (i2) => i2.status === "pendente" && i2.pedido.artista && i2.pedido.tokensBase.length > 0 && !i2.pedido.remixer
  );
  if (aConferir.length === 0) return;
  const { portas, p, regras } = lote;
  const { tela, musicBrainz } = portas;
  const total = aConferir.length;
  tela.escrever(
    `Conferindo os titulos no catalogo do MusicBrainz (${total} faixas; 1 consulta/s, cache de 7 dias; -SemCatalogo desliga)...`,
    "cinzaEscuro"
  );
  lote.emitir({ type: "catalog.progress", done: 0, total });
  if (await musicBrainz.gravacoes('artistname:"daft punk"', 1, 0) === null) {
    tela.escrever("  (catalogo do MusicBrainz indisponivel agora; seguindo sem conferir)", "amareloEscuro");
    lote.emitir({
      type: "warning",
      code: "musicbrainz_unavailable",
      message: "catalogo do MusicBrainz indisponivel; seguindo sem conferir"
    });
    return;
  }
  const catalogo = new Catalogo(lote);
  const relatorio = [];
  const conta = { ok: 0, corrigidas: 0, fora: 0, semDados: 0 };
  let i = 0;
  const registrar = (it, resultado, detalhe2 = "", parecidos = []) => {
    relatorio.push(detalhe2 ? `${resultado}	${it.line}	${detalhe2}` : `${resultado}	${it.line}`);
    lote.emitir({
      type: "catalog.result",
      key: it.key,
      line: it.line,
      result: resultado === "?" ? "INDISPONIVEL" : resultado,
      searchLine: it.searchLine,
      similar: parecidos,
      detail: detalhe2
    });
  };
  const conferir = async (it) => {
    const pedido = it.pedido;
    const faixas = await catalogo.faixasDoArtista(pedido.artista);
    if (faixas === null) {
      conta.semDados++;
      registrar(it, "?", "(catalogo indisponivel)");
      return;
    }
    const doArtista = (g) => temArtista(pedido, normalizar(g.artista));
    const minhas = faixas.filter(doArtista);
    let achado = acharNoCatalogo(pedido, minhas, regras.toleraGrafia);
    if (achado.tipo !== "exato") {
      const mais = (await catalogo.direta(pedido)).filter(doArtista);
      if (mais.length) {
        minhas.push(...mais);
        achado = acharNoCatalogo(pedido, minhas, regras.toleraGrafia);
      }
    }
    if (minhas.length === 0) {
      conta.semDados++;
      registrar(it, "SEM DADOS", "(artista nao encontrado no MusicBrainz: busca normal)");
      return;
    }
    const totalNoCatalogo = catalogo.totais.get(normalizar(pedido.artista)) ?? 0;
    if (achado.tipo === "exato") {
      conta.ok++;
      registrar(it, "OK");
    } else if (achado.tipo === "fora" && totalNoCatalogo > faixas.length) {
      conta.semDados++;
      registrar(
        it,
        "NAO CONFIRMADO",
        `(catalogo de '${pedido.artista}' cortado: ${totalNoCatalogo} gravacoes com esse nome; busca normal)`
      );
    } else if (achado.tipo === "fora") {
      conta.fora++;
      it.fora = true;
      const parecidos = achado.sugestoes.length ? `parecidos: ${achado.sugestoes.join(" | ")}` : "nenhum titulo parecido";
      it.catNote = `titulo nao existe no catalogo de '${pedido.artista}' no MusicBrainz (${minhas.length} faixas); ${parecidos}`;
      registrar(it, "NAO EXISTE", parecidos, achado.sugestoes);
    } else {
      conta.corrigidas++;
      trocarTitulo(it, achado.base, p.SemBuscaArtista, o.faixasPorArtista);
      it.corrected = `titulo corrigido pelo catalogo: '${pedido.base}' -> '${achado.base}'`;
      registrar(it, "CORRIGIDO", `-> ${it.searchLine}`);
      tela.escrever(`  ~  ${it.line}  ->  ${it.searchLine}`, "cianoEscuro");
    }
  };
  for (const it of aConferir) {
    if (o.parar()) break;
    i++;
    if (i > 1) lote.emitir({ type: "catalog.progress", done: i - 1, total });
    if (!musicBrainz.disponivel()) {
      registrar(it, "?", "(MusicBrainz parou de responder)");
      conta.semDados++;
      continue;
    }
    if (i % 15 === 0) tela.escrever(`  ... ${i}/${total}`, "cinzaEscuro");
    try {
      await conferir(it);
    } catch (e) {
      conta.semDados++;
      registrar(it, "?", `(erro: ${e.message})`);
    }
  }
  lote.emitir({ type: "catalog.progress", done: i, total });
  try {
    gravarLinhas(portas.disco, lote.arquivos.catalogo, [
      `# Conferencia dos titulos no catalogo do MusicBrainz (${lote.id})`,
      "# OK = existe | CORRIGIDO = grafia/titulo completado (a busca usa o titulo corrigido)",
      "# NAO EXISTE = o artista esta no MusicBrainz, mas esse titulo nao: provavelmente errado na lista",
      "# NAO CONFIRMADO = nome de artista comum (catalogo cortado): nao da para afirmar que nao existe; busca normal",
      "# SEM DADOS = artista nao esta no MusicBrainz (comum em edits/bootlegs): busca normal",
      "",
      ...relatorio
    ]);
  } catch {
  }
  tela.escrever(
    `Catalogo: ${conta.ok} confirmadas | ${conta.corrigidas} corrigidas | ${conta.fora} NAO EXISTEM no catalogo | ${conta.semDados} sem dados  (${lote.arquivos.catalogo})`,
    "ciano"
  );
  if (conta.fora > 0) {
    tela.escrever(
      p.PularForaDoCatalogo ? `  as ${conta.fora} que nao existem serao puladas (-PularForaDoCatalogo)` : `  as ${conta.fora} que nao existem ficam para o fim (use -PularForaDoCatalogo para nem buscar)`,
      "amarelo"
    );
  }
}
class Importador {
  constructor(lote) {
    this.lote = lote;
    this.ultimo = lote.portas.relogio.agora();
  }
  lote;
  rodando = null;
  /** quando o último lote começou (ou o início da execução) */
  ultimo;
  get emAndamento() {
    return this.rodando !== null;
  }
  /** Começa um lote quando há o bastante, nada mais para baixar ou já faz tempo. */
  iniciarSeForHora() {
    if (this.rodando) return;
    const { itens, p, portas } = this.lote;
    const esperando = itens.filter((i) => i.status === "importar").length;
    if (esperando === 0) return;
    const ocupado = itens.some((i) => ["pendente", "buscando", "pronta", "baixando"].includes(i.status));
    if (esperando >= p.LoteBeets || !ocupado || portas.relogio.agora() - this.ultimo >= 9e4) this.iniciar();
  }
  iniciar() {
    const { itens, p, portas, caminhos: caminhos2 } = this.lote;
    const faixas = itens.filter((i) => i.status === "importar").slice(0, p.LoteBeets);
    if (faixas.length === 0) return;
    const pastas = faixas.map((i) => `/downloads/${relative(caminhos2.downloads, i.local).replace(/\\/g, "/")}`);
    for (const faixa of faixas) faixa.status = "importando";
    const rodando = { faixas, resultado: null, fim: Promise.resolve() };
    rodando.fim = portas.beets.importar(pastas).catch(() => ({ codigo: null, saida: [] })).then((r) => {
      rodando.resultado = r;
    });
    this.rodando = rodando;
    this.ultimo = portas.relogio.agora();
    portas.tela.escrever(`  [beets] importando lote de ${faixas.length} faixa(s) em segundo plano...`, "cinzaEscuro");
    this.lote.emitir({ type: "beets.batch", phase: "start", count: faixas.length, keys: faixas.map((i) => i.key) });
  }
  /** Recolhe o resultado, se o lote terminou. Com `esperar`, aguarda terminar. */
  async conferir(esperar = false) {
    const rodando = this.rodando;
    if (!rodando) return;
    if (esperar) await rodando.fim;
    const r = rodando.resultado;
    if (!r) return;
    const { portas, arquivos, caminhos: caminhos2 } = this.lote;
    const ok = r.codigo === 0;
    try {
      anexarLinhas(portas.disco, arquivos.logDoBeets, [
        `==== lote ${horaCompleta(portas.relogio.agora())} (codigo ${r.codigo ?? ""})`,
        ...r.saida
      ]);
    } catch {
    }
    const erros = [...new Set(r.saida.filter((l) => /^\*\* |^error|error in/i.test(l)))].slice(0, 3);
    for (const erro of erros) portas.tela.escrever(`  [beets] ${erro}`, "amareloEscuro");
    for (const faixa of rodando.faixas) finalizar(this.lote, faixa, ok ? "importada" : "baixada (beets falhou)");
    portas.tela.escrever(
      `  [beets] lote concluido: ${rodando.faixas.length} faixa(s) ${ok ? "importadas" : `COM ERRO (veja ${arquivos.logDoBeets})`}`,
      ok ? "verde" : "vermelho"
    );
    this.lote.emitir({
      type: "beets.batch",
      phase: "end",
      count: rodando.faixas.length,
      ok,
      errors: erros,
      log: caminhoRelativo(caminhos2.raiz, arquivos.logDoBeets)
    });
    this.rodando = null;
  }
}
const MAXIMO_DE_ERROS_SEGUIDOS = 20;
async function rodarLaco(lote, partes) {
  const { buscador, importador, andamento, parar } = partes;
  const { portas, p } = lote;
  const com = (status) => lote.itens.filter((i) => i.status === status);
  let errosSeguidos = 0;
  let ultimaLinhaDeProgresso = portas.relogio.agora();
  while (!parar()) {
    if (lote.itens.every((i) => ehFinal(i.status)) && !importador.emAndamento) break;
    try {
      await buscador.acompanharCanario();
      if (!buscador.temCanario && com("verificar").length > 0) await buscador.iniciarCanario();
      for (const it of com("buscando")) {
        try {
          await buscador.acompanhar(it);
        } catch (e) {
          if (e instanceof ErroDoSlskd) throw e;
          const motivo = e.message;
          portas.tela.escrever(`  !  erro analisando a busca de '${it.line}': ${motivo}`, "amareloEscuro");
          if (it.status === "buscando") {
            finalizar(lote, it, "falhou", `erro interno ao analisar a busca: ${motivo}`);
          }
        }
      }
      if (com("buscando").length < p.Buscas && com("pronta").length < p.Paralelo && portas.relogio.agora() - buscador.ultimaBusca >= 2e3 && buscador.temOrcamento()) {
        const proxima = await buscador.proximaPendente();
        if (proxima) {
          if (proxima.etapa === 0) {
            const como = proxima.searchLine ? `  (como: ${proxima.searchLine})` : "";
            portas.tela.escrever(`  ?  buscando: ${proxima.line}${como}`, "cinza");
          } else if (etapaAtual(proxima).tipo === "artist") {
            portas.tela.escrever(`  ?  buscando so pelo artista: ${proxima.pedido.artista}`, "cinza");
          }
          await buscador.iniciar(proxima);
        }
      }
      const baixando = com("baixando");
      let ativos = baixando.filter((i) => !i.remoteQueued).length;
      let total = baixando.length;
      for (const it of com("pronta")) {
        if (ativos >= p.Paralelo || total >= 3 * p.Paralelo) break;
        await iniciarDownload(lote, it);
        if (it.status === "baixando") {
          ativos++;
          total++;
        }
      }
      await acompanharDownloads(lote);
      errosSeguidos = 0;
    } catch (e) {
      errosSeguidos++;
      const motivo = e.message;
      portas.tela.escrever(
        `  !  erro falando com o slskd (${errosSeguidos}): ${motivo} -- tentando de novo em 15s`,
        "amarelo"
      );
      lote.emitir({
        type: "warning",
        code: "slskd_unreachable",
        message: motivo,
        streak: errosSeguidos,
        maxStreak: MAXIMO_DE_ERROS_SEGUIDOS
      });
      if (errosSeguidos >= MAXIMO_DE_ERROS_SEGUIDOS) {
        portas.tela.escrever("  !  slskd fora do ar ha muito tempo; parando. Rode de novo para continuar.", "vermelho");
        return "slskd-fora";
      }
      await portas.relogio.dormir(15e3);
      continue;
    }
    await importador.conferir();
    importador.iniciarSeForHora();
    andamento.publicarFaixas();
    andamento.publicarProgresso();
    if (portas.relogio.agora() - ultimaLinhaDeProgresso >= 3e4) {
      andamento.mostrar();
      ultimaLinhaDeProgresso = portas.relogio.agora();
    }
    await portas.relogio.dormir(1500);
  }
  return "fim";
}
function resumoPorStatus(itens) {
  const grupos = /* @__PURE__ */ new Map();
  for (const it of itens) grupos.set(it.status, (grupos.get(it.status) ?? 0) + 1);
  return [...grupos].sort((a, b) => b[1] - a[1]);
}
function detalhe(it) {
  if (it.note) return it.note;
  return it.via ? `${it.local}  [${it.via}]` : it.local;
}
function gravarRelatorios(lote, minutos) {
  const { itens, arquivos, usuariosRuins } = lote;
  const { disco, tela } = lote.portas;
  gravarLinhas(
    disco,
    arquivos.resultado,
    itens.map((it) => `${it.status.toUpperCase()}	${it.line}	${detalhe(it)}`)
  );
  const faltaram = itens.filter((i) => i.status === "falhou" || i.status === "nao encontrada");
  if (faltaram.length) {
    gravarLinhas(
      disco,
      arquivos.naoBaixadas,
      faltaram.map((i) => i.line)
    );
  }
  tela.escrever("");
  tela.escrever(`==== Resumo (${arredondar(minutos)} min) ====`, "ciano");
  for (const [status, n] of resumoPorStatus(itens)) tela.escrever(`${String(n).padStart(5)}  ${status}`);
  tela.escrever(`Relatorio: ${arquivos.resultado}`);
  if (disco.existe(arquivos.logDoBeets)) tela.escrever(`Log do beets: ${arquivos.logDoBeets}`);
  if (disco.existe(arquivos.diagnostico)) {
    tela.escrever(`Por que nao achou (arquivos recusados): ${arquivos.diagnostico}`);
  }
  const soFormato = itens.filter((i) => i.status === "nao encontrada" && /^existe, mas/i.test(i.note)).length;
  const fora = itens.filter((i) => i.fora && i.status === "nao encontrada").length;
  if (fora) {
    tela.escrever(
      `${fora} nao encontrada(s) nem existem no catalogo do artista (titulo provavelmente errado na lista): veja ${arquivos.catalogo}`,
      "amarelo"
    );
  }
  if (usuariosRuins.tamanho) {
    const piores = usuariosRuins.emOrdem().slice(0, 5).map((u) => `${u.chave} x${u.total}`);
    tela.escrever(`Usuarios que travaram (evitados nas faixas seguintes): ${piores.join(", ")}`, "cinzaEscuro");
  }
  if (soFormato) {
    tela.escrever(
      `${soFormato} faixa(s) existem, mas so em AIFF/AAC, MP3 ou outro formato recusado: rode as nao baixadas com -AceitarAacAiff -AceitarMp3320 -AceitarMp3Menor`,
      "amarelo"
    );
  }
  if (faltaram.length) {
    tela.escrever(
      `Para tentar de novo so as que faltaram:  baixar-lista.bat lotes\\nao-baixadas-${lote.id}.txt -AceitarMp3Menor -AceitarWav`,
      "amarelo"
    );
  }
}
function entrarNaTrava(d, arquivo, id, eu) {
  const dados = d.disco.ler(arquivo);
  if (dados !== null) {
    const primeira = linhasDoTexto(decodificarTexto(dados).replace(BOM, ""))[0] ?? "";
    const [pid = "", desde = "", , processo = ""] = primeira.split("	");
    const outro = Number(pid);
    if (Number.isInteger(outro) && outro > 0 && outro !== eu.pid) {
      const nome = d.nomeDoProcesso(outro)?.toLowerCase();
      if (nome && (nome === "powershell" || nome === "pwsh" || nome === processo.toLowerCase())) {
        throw new ErroDoLote(
          CODIGO.jaRodando,
          `Esta lista ja esta sendo baixada por outro processo (PID ${outro}, desde ${desde}). Espere terminar ou pare aquele lote.`
        );
      }
    }
  }
  d.disco.gravar(arquivo, `${eu.pid}	${carimboSemFuso(d.relogio.agora())}	${id}	${eu.processo}
`);
  return {
    sair() {
      try {
        d.disco.apagar(arquivo);
      } catch {
      }
    }
  };
}
const OPCOES = [
  "Paralelo",
  "Buscas",
  "BuscasPorJanela",
  "Tentativas",
  "FilaMaxMin",
  "FilaUltimoMin",
  "DownloadMaxMin",
  "LoteBeets",
  "PausaBloqueioMin",
  "AceitarAacAiff",
  "AceitarMp3320",
  "AceitarMp3Menor",
  "Retentar",
  "NaoPularExistentes",
  "SemBeets",
  "SemBuscaArtista",
  "TituloAproximado",
  "NaoTolerarGrafia",
  "SemCatalogo",
  "PularForaDoCatalogo",
  "Versoes",
  "DuracaoMinima",
  "SlskdUrl"
];
function comRegistro(tela, disco, arquivo) {
  return {
    escrever(texto2, cor) {
      tela.escrever(texto2, cor);
      try {
        disco.anexar(arquivo, `${texto2}\r
`);
      } catch {
      }
    }
  };
}
function relativos(raiz, arquivos) {
  return Object.fromEntries(
    Object.entries(arquivos).filter((e) => e[1] !== null).map(([nome, caminho]) => [nome, caminhoRelativo(raiz, caminho)])
  );
}
async function executarLote(x) {
  const { p, caminhos: caminhos2, disco } = x;
  const { raiz } = caminhos2;
  const emitir = criarEmissor(disco, { agora: x.agora, dormir: async () => void 0 }, caminhos2.eventos);
  let tela = x.tela;
  let trava = null;
  let itens = [];
  let daExecucao = {};
  let registro = "";
  let encerrada = false;
  const encerrar = (reason, exitCode, message = "") => {
    if (encerrada) return;
    encerrada = true;
    trava?.sair();
    if (caminhos2.parada) {
      try {
        disco.apagar(caminhos2.parada);
      } catch {
      }
    }
    const existentes = Object.fromEntries(Object.entries(daExecucao).filter(([, c]) => c !== null && disco.existe(c)));
    emitir({
      type: "run.end",
      reason,
      exitCode,
      message,
      summary: Object.fromEntries(resumoPorStatus(itens)),
      files: relativos(raiz, existentes)
    });
  };
  try {
    const env = lerEnvDaRaiz(disco, raiz);
    const chave = chaveDoSlskd(disco, raiz, env);
    const versoes = conferirParametros(disco, p, chave, caminhos2.lista);
    const id = p.IdExecucao || idDaExecucao(x.agora());
    disco.criarPasta(caminhos2.lotes);
    const nome = nomeDaLista(caminhos2.lista);
    const emLotes = (arquivo) => join(caminhos2.lotes, arquivo);
    const arquivos = {
      resultado: emLotes(`resultado-${id}.txt`),
      naoBaixadas: emLotes(`nao-baixadas-${id}.txt`),
      diagnostico: emLotes(`diagnostico-${id}.txt`),
      catalogo: emLotes(`catalogo-${id}.txt`),
      logDoBeets: emLotes(`beets-${id}.log`),
      registro: emLotes(`execucao-${id}.log`),
      memoria: emLotes(`estado-${nome}.tsv`),
      trava: emLotes(`estado-${nome}.lock`),
      cacheDoCatalogo: emLotes("catalogo-mb")
    };
    try {
      disco.gravar(arquivos.registro, BOM);
      tela = comRegistro(x.tela, disco, arquivos.registro);
      registro = arquivos.registro;
    } catch {
    }
    const portas = { ...x.portas(chave, env.get("MUSICBRAINZ_CONTATO") ?? ""), tela };
    const { relogio, slskd } = portas;
    let paradaPedida = false;
    const paradaDoUsuario = () => {
      if (!paradaPedida && caminhos2.parada && disco.existe(caminhos2.parada)) {
        paradaPedida = true;
        tela.escrever("Parada pedida: terminando o que esta em andamento e gravando os relatorios...", "amarelo");
        emitir({ type: "run.stopping", reason: "user" });
      }
      return paradaPedida;
    };
    const parar = () => paradaDoUsuario() || x.interrompido();
    let linhas;
    try {
      const dados = disco.ler(caminhos2.lista);
      if (dados === null) throw new Error(`Arquivo de lista nao encontrado: ${caminhos2.lista}`);
      linhas = lerLista(caminhos2.lista, decodificarTexto(dados));
    } catch (e) {
      throw new ErroDoLote(CODIGO.config, e.message);
    }
    const porArtista = new Contador();
    for (const l of linhas) {
      const artista = interpretarLinha(l.linha).chaveArtista;
      if (artista) porArtista.somar(artista);
    }
    const faixasPorArtista = (chaveArtista) => porArtista.total(chaveArtista);
    const vistas = /* @__PURE__ */ new Set();
    for (const l of linhas) {
      const key = normalizar(l.linha);
      if (!key || vistas.has(key)) continue;
      vistas.add(key);
      const pedido = { ...interpretarLinha(l.linha), duracao: l.duracao };
      itens.push(novoItem(l.linha, key, pedido, montarEtapas(pedido, faixasPorArtista, p.SemBuscaArtista)));
    }
    if (itens.length === 0) throw new ErroDoLote(CODIGO.config, `A lista esta vazia: ${caminhos2.lista}`);
    tela.escrever(`Lista: ${caminhos2.lista}  (${itens.length} faixas unicas)`, "ciano");
    trava = entrarNaTrava({ disco, relogio, nomeDoProcesso: portas.nomeDoProcesso }, arquivos.trava, id, x.eu);
    daExecucao = {
      result: arquivos.resultado,
      notDownloaded: arquivos.naoBaixadas,
      diagnostic: arquivos.diagnostico,
      catalog: arquivos.catalogo,
      beetsLog: arquivos.logDoBeets,
      runLog: arquivos.registro,
      state: arquivos.memoria,
      events: caminhos2.eventos
    };
    emitir({
      type: "run.start",
      id,
      pid: x.eu.pid,
      list: caminhoRelativo(raiz, caminhos2.lista),
      listName: nome,
      total: itens.length,
      options: Object.fromEntries(OPCOES.map((o) => [o, p[o]])),
      files: relativos(raiz, daExecucao),
      powershell: "",
      engine: { name: "typescript", ...x.motor }
    });
    let respondeu = false;
    let ultimoErro = "";
    let chaveRecusada = false;
    for (let tentativa = 1; tentativa <= 12 && !parar(); tentativa++) {
      try {
        await slskd.aplicacao();
        respondeu = true;
        break;
      } catch (e) {
        ultimoErro = e.message;
        chaveRecusada = e instanceof ErroDoSlskd && (e.status === 401 || e.status === 403);
        if (chaveRecusada) break;
        if (tentativa === 1) tela.escrever(`Aguardando o slskd responder em ${p.SlskdUrl} ...`, "cinzaEscuro");
        await relogio.dormir(1e4);
      }
    }
    if (!respondeu && !parar()) {
      throw new ErroDoLote(
        chaveRecusada ? CODIGO.config : CODIGO.slskdFora,
        `Nao consegui falar com o slskd em ${p.SlskdUrl} (a stack esta no ar? API key correta?). Detalhe: ${ultimoErro}`
      );
    }
    try {
      const { shares } = await slskd.aplicacao();
      if (shares && !shares.scanning && !shares.files) {
        await slskd.varrerCompartilhamentos();
        tela.escrever(
          "O slskd estava compartilhando 0 arquivos: pedi uma nova varredura da biblioteca (music\\).",
          "amarelo"
        );
        tela.escrever(
          "  (quem nao compartilha nada costuma ser recusado ou ficar no fim da fila dos outros usuarios)",
          "cinzaEscuro"
        );
      }
    } catch {
    }
    const lote = {
      p,
      regras: {
        toleraGrafia: !p.NaoTolerarGrafia,
        tituloAproximado: p.TituloAproximado,
        aceitarAacAiff: p.AceitarAacAiff,
        aceitarMp3320: p.AceitarMp3320,
        aceitarMp3Menor: p.AceitarMp3Menor,
        versoes,
        duracaoMinima: p.DuracaoMinima
      },
      portas,
      caminhos: caminhos2,
      arquivos,
      id,
      emitir,
      itens,
      usuariosRuins: new Contador()
    };
    const buscador = new Buscador(lote);
    const memoria = lerMemoria(disco, arquivos.memoria);
    const pulam = statusQuePulam(p.Retentar);
    let biblioteca = null;
    if (!p.NaoPularExistentes && !p.SemBeets) {
      tela.escrever("Lendo a biblioteca do beets...", "cinzaEscuro");
      const faixas = await portas.beets.listarBiblioteca();
      biblioteca = faixas === null ? null : montarBiblioteca(faixas);
      if (biblioteca) tela.escrever(`  ${biblioteca.total} faixas na biblioteca`, "cinzaEscuro");
      else tela.escrever("  (nao consegui ler a biblioteca; nada sera pulado por ela)", "amareloEscuro");
    }
    let jaFeitas = 0;
    let naBiblioteca = 0;
    for (const it of itens) {
      const antes = memoria.get(it.key);
      if (antes !== void 0 && pulam.has(antes.toLowerCase())) {
        it.status = "ja feita";
        it.note = `execucao anterior: ${antes}`;
        jaFeitas++;
      } else if (acharNaBiblioteca(biblioteca, it.pedido)) {
        naBiblioteca++;
        finalizar(lote, it, "ja na biblioteca");
      }
    }
    const aProcessar = itens.length - jaFeitas - naBiblioteca;
    tela.escrever(
      `Pulando: ${jaFeitas} ja feitas em execucoes anteriores, ${naBiblioteca} ja na biblioteca. A processar: ${aProcessar}`,
      "ciano"
    );
    if (jaFeitas > 0 && !p.Retentar) {
      tela.escrever("  (use -Retentar para tentar de novo as que falharam antes)", "cinzaEscuro");
    }
    emitir({
      type: "run.skip",
      alreadyDone: jaFeitas,
      inLibrary: naBiblioteca,
      toProcess: aProcessar,
      libraryChecked: biblioteca !== null
    });
    new Andamento(lote, buscador, 0).publicarFaixas();
    if (!p.SemCatalogo) {
      await conferirNoCatalogo(lote, { parar, faixasPorArtista });
      for (const it of itens) {
        if (it.status === "pendente" && it.searchLine && acharNaBiblioteca(biblioteca, it.pedido)) {
          finalizar(lote, it, "ja na biblioteca");
        }
      }
      const fora = itens.filter((i) => i.fora);
      if (p.PularForaDoCatalogo) {
        for (const it of fora) {
          if (it.status === "pendente") finalizar(lote, it, "nao encontrada", `nao buscada: ${it.catNote}`);
        }
      }
      itens = [...itens.filter((i) => !i.fora), ...fora];
      lote.itens = itens;
      new Andamento(lote, buscador, 0).publicarFaixas();
    }
    const andamento = new Andamento(lote, buscador, itens.filter((i) => ehFinal(i.status)).length);
    const importador = new Importador(lote);
    tela.escrever(
      `Downloads: ${p.Paralelo} em paralelo | buscas: ${p.Buscas} (max ${p.BuscasPorJanela} a cada 220 s) | beets em lotes de ${p.LoteBeets} | Ctrl+C para parar (rode de novo para continuar)`,
      "cinzaEscuro"
    );
    portas.acordado.ligar();
    let fim = "fim";
    try {
      fim = await rodarLaco(lote, { buscador, importador, andamento, parar });
    } finally {
      if (importador.emAndamento) {
        tela.escrever("Aguardando o lote do beets terminar...", "cinzaEscuro");
        await importador.conferir(true);
      }
      portas.acordado.desligar();
      gravarRelatorios(lote, andamento.minutosDeExecucao);
      andamento.publicarFaixas();
    }
    if (paradaPedida) {
      encerrar("user", CODIGO.parado);
      return CODIGO.parado;
    }
    if (fim === "slskd-fora") {
      encerrar("slskd_down", CODIGO.slskdFora, "slskd fora do ar ha muito tempo");
      return CODIGO.slskdFora;
    }
    if (x.interrompido()) {
      encerrar("interrupted", CODIGO.interrompido, "interrompido (Ctrl+C)");
      return CODIGO.interrompido;
    }
    encerrar("completed", CODIGO.concluido);
    return CODIGO.concluido;
  } catch (e) {
    const erro = e;
    const codigo = erro instanceof ErroDoLote ? erro.codigo : CODIGO.erro;
    tela.escrever("");
    tela.escrever(`ERRO: ${erro.message}`, "vermelho");
    if (!(erro instanceof ErroDoLote) && erro.stack) tela.escrever(erro.stack, "vermelho");
    if (registro) tela.escrever(`  (registro completo em ${registro})`, "cinzaEscuro");
    const motivos = {
      [CODIGO.slskdFora]: "slskd_down",
      [CODIGO.config]: "config",
      [CODIGO.jaRodando]: "locked"
    };
    encerrar(motivos[codigo] ?? "error", codigo, erro.message);
    return codigo;
  }
}
const PADROES = {
  Lista: "lista.txt",
  Paralelo: 5,
  Buscas: 2,
  BuscasPorJanela: 30,
  Tentativas: 5,
  FilaMaxMin: 4,
  FilaUltimoMin: 30,
  DownloadMaxMin: 20,
  LoteBeets: 10,
  AceitarAacAiff: false,
  AceitarMp3320: false,
  AceitarMp3Menor: false,
  AceitarWav: false,
  Retentar: false,
  NaoPularExistentes: false,
  SemBeets: false,
  SemBuscaArtista: false,
  RetryMin: 10,
  PausaBloqueioMin: 15,
  TituloAproximado: false,
  NaoTolerarGrafia: false,
  SemCatalogo: false,
  PularForaDoCatalogo: false,
  Versoes: "",
  DuracaoMinima: 0,
  SlskdUrl: "http://localhost:5030",
  BeetsLib: "/music/.beets_library.db",
  BeetsDir: "/music",
  Eventos: "",
  ArquivoParada: "",
  IdExecucao: "",
  SoAnalisar: false,
  AnalisarBiblioteca: false,
  SaidaAnalise: ""
};
const NOMES = Object.keys(PADROES);
function procurar(escrito) {
  const p = escrito.toLowerCase();
  const exato = NOMES.find((n) => n.toLowerCase() === p);
  if (exato) return exato;
  const comecam = NOMES.filter((n) => n.toLowerCase().startsWith(p));
  const [unico] = comecam;
  if (comecam.length === 1 && unico) return unico;
  throw new Error(
    comecam.length > 1 ? `O parametro -${escrito} e ambiguo: ${comecam.map((n) => `-${n}`).join(", ")}.` : `Parametro desconhecido: -${escrito}.`
  );
}
function ler(nome, texto2) {
  if (typeof PADROES[nome] !== "number") return texto2;
  const t = texto2.trim();
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(t)) throw new Error(`-${nome} precisa de um numero: ${texto2}`);
  return arredondar(Number(t));
}
function lerParametros(argumentos) {
  const definidos = /* @__PURE__ */ new Map();
  const semNome = [];
  for (let i = 0; i < argumentos.length; i++) {
    const a = argumentos[i] ?? "";
    const m = /^-([A-Za-z][A-Za-z0-9]*)(?::(.*))?$/s.exec(a);
    if (!m) {
      semNome.push(a);
      continue;
    }
    const nome = procurar(m[1] ?? "");
    if (definidos.has(nome)) throw new Error(`O parametro -${nome} foi informado duas vezes.`);
    const junto = m[2];
    if (typeof PADROES[nome] === "boolean") {
      definidos.set(nome, junto === void 0 || !/^\$?false$|^0$/i.test(junto));
      continue;
    }
    const valor = junto !== void 0 && junto !== "" ? junto : argumentos[++i];
    if (valor === void 0) throw new Error(`Falta o valor de -${nome}.`);
    definidos.set(nome, ler(nome, valor));
  }
  for (const valor of semNome) {
    const nome = NOMES.find((n) => typeof PADROES[n] !== "boolean" && !definidos.has(n));
    if (!nome) throw new Error(`Valor sem parametro: ${valor}`);
    definidos.set(nome, ler(nome, valor));
  }
  return { ...PADROES, ...Object.fromEntries(definidos) };
}
const NODE_MINIMO = 24;
const dockerDuble = () => process.env["SOULCRATE_MOTOR_DOCKER"] || void 0;
async function analisar(raiz, p) {
  const env = lerEnvDaRaiz(discoReal, raiz);
  conferirParametros(discoReal, p, chaveDoSlskd(discoReal, raiz, env), naRaiz(raiz, p.Lista));
  const beets = beetsPeloDocker({ raiz, biblioteca: p.BeetsLib, pasta: p.BeetsDir, dockerDuble: dockerDuble() });
  const analise = await analisarLista({ disco: discoReal, beets, caminhos: caminhos(raiz, p, env) }, p);
  const json = JSON.stringify(analise);
  if (p.SaidaAnalise) discoReal.gravar(naRaiz(raiz, p.SaidaAnalise), json);
  else process.stdout.write(`${json}
`);
  return analise.ok ? CODIGO.concluido : CODIGO.config;
}
async function principal(argumentos) {
  const informada = process.env["SOULCRATE_RAIZ"];
  const raiz = informada ? resolve(informada) : dirname(fileURLToPath(import.meta.url));
  if (Number(process.versions.node.split(".")[0]) < NODE_MINIMO) {
    process.stderr.write(
      `ERRO: o lote precisa do Node.js ${NODE_MINIMO} ou mais novo (este e o ${process.versions.node}). Instale em https://nodejs.org ou use o app do Soulcrate.
`
    );
    return CODIGO.config;
  }
  const p = lerParametros(argumentos);
  if (p.SoAnalisar) return analisar(raiz, p);
  const relogio = relogioReal();
  let interrompido = false;
  for (const sinal of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) {
    process.on(sinal, () => {
      interrompido = true;
      relogio.interromper();
    });
  }
  const tela = telaDoTerminal(process.stdout);
  const lugares = caminhos(raiz, p, lerEnvDaRaiz(discoReal, raiz));
  const versao = discoReal.ler(resolve(raiz, "VERSION"));
  return executarLote({
    p,
    caminhos: lugares,
    disco: discoReal,
    tela,
    agora: relogio.agora,
    eu: { pid: process.pid, processo: basename(process.execPath).replace(/\.exe$/i, "") },
    motor: { version: versao ? decodificarTexto(versao).trim() : "", node: process.versions.node },
    interrompido: () => interrompido,
    portas: (chave, contato) => ({
      slskd: slskdHttp(p.SlskdUrl, chave),
      musicBrainz: musicBrainzHttp(relogio, contato),
      beets: beetsPeloDocker({ raiz, biblioteca: p.BeetsLib, pasta: p.BeetsDir, dockerDuble: dockerDuble() }),
      disco: discoReal,
      relogio,
      tela,
      acordado: manterAcordado(),
      nomeDoProcesso,
      novoId: randomUUID
    })
  });
}
principal(process.argv.slice(2)).then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (erro) => {
    process.stderr.write(`ERRO: ${erro.message}
`);
    process.exitCode = erro.codigo ?? CODIGO.config;
  }
);
