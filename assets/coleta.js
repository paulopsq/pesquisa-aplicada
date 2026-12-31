/* Coleta de Questionarios — ferramenta dos membros do Pesquisa Aplicada.
   Planos Profissional/Empresarial/ADM (trava real no banco, via RLS).
   Identidade azul-petroleo #0d4f57 + dourado #c98a2d. */
(function () {
  "use strict";
  var SUPABASE_URL = "https://vecknrndcjhoglhkbbdb.supabase.co";
  var SUPABASE_ANON = "sb_publishable_2Whxz6bIFlCjwOdldw2Xxw_zoozCIad";
  var SITE = "https://pesquisaaplicada.com.br";
  var TIPOS = {
    unica: "Escolha única",
    multipla: "Múltipla escolha (várias respostas)",
    escala5: "Escala de 1 a 5",
    escala10: "Escala de 0 a 10 (NPS)",
    texto: "Texto livre"
  };
  var sb = null, plano = null, usuario = null;
  var atual = null;        // questionario em edicao
  var respostasCache = []; // respostas do questionario aberto nos resultados
  var filtroCorte = { campo: "", valor: "" };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function uid() {
    return "q" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }
  function novoSlug() {
    var a = "abcdefghjkmnpqrstuvwxyz23456789", s = "";
    for (var i = 0; i < 10; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  }
  function linkPublico(q) { return SITE + "/responder/?q=" + q.slug; }
  function msg(t, erro) {
    var m = $("coleta-msg");
    if (!m) return;
    m.textContent = t || "";
    m.style.display = t ? "block" : "none";
    m.style.background = erro ? "#fdecea" : "#e8f3f1";
    m.style.color = erro ? "#8c1d18" : "#0d4f57";
  }

  function css() {
    if ($("coleta-css")) return;
    var st = document.createElement("style");
    st.id = "coleta-css";
    st.textContent = [
      "#coleta-wrap{max-width:1100px;margin:0 auto;padding:20px clamp(12px,3vw,40px) 60px;font-family:system-ui,Arial,sans-serif;color:#123}",
      "#coleta-wrap h2{color:#0d4f57;margin:6px 0 4px}",
      "#coleta-wrap h3{color:#0d4f57;margin:22px 0 8px}",
      ".coleta-sub{color:#456;margin:0 0 16px}",
      "#coleta-msg{display:none;font-weight:700;border-radius:10px;padding:10px 14px;margin:12px 0}",
      ".coleta-btn{width:auto;padding:10px 18px;margin:4px 6px 4px 0;border-radius:10px;border:0;background:#0d4f57;color:#fff;font-weight:700;cursor:pointer}",
      ".coleta-btn.ouro{background:#c98a2d;color:#013b43}",
      ".coleta-btn.claro{background:#e8f3f1;color:#0d4f57;border:1px solid #0d4f57}",
      ".coleta-btn.perigo{background:#a33}",
      ".coleta-btn:disabled{opacity:.55;cursor:default}",
      ".coleta-card{background:#fff;border:1px solid #d7e4e1;border-radius:14px;padding:16px 18px;margin:12px 0;box-shadow:0 2px 8px #0001}",
      ".coleta-selo{display:inline-block;padding:2px 10px;border-radius:999px;font-size:.82rem;font-weight:700}",
      ".selo-rascunho{background:#e8f3f1;color:#0d4f57}.selo-aberta{background:#d9f2e2;color:#14532d}.selo-encerrada{background:#f3e2e2;color:#7a1f1f}",
      "#coleta-wrap input[type=text],#coleta-wrap textarea,#coleta-wrap select{width:100%;padding:10px;margin:5px 0;border-radius:10px;border:1px solid #bbb;box-sizing:border-box;font:inherit}",
      ".coleta-pergunta{background:#fbfdfc;border:1px solid #d7e4e1;border-left:5px solid #c98a2d;border-radius:12px;padding:14px;margin:12px 0}",
      ".coleta-linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center}",
      ".coleta-linha>*{flex:1;min-width:160px}",
      ".coleta-mini{width:auto;padding:6px 12px;margin:2px;border-radius:8px;border:1px solid #0d4f57;background:#fff;color:#0d4f57;font-weight:700;cursor:pointer}",
      ".coleta-barra{display:flex;align-items:center;gap:10px;margin:6px 0}",
      ".coleta-barra .rot{width:38%;min-width:120px}",
      ".coleta-barra .trilho{flex:1;background:#e8f3f1;border-radius:8px;height:24px}",
      ".coleta-barra .fill{background:#0d4f57;border-radius:8px;height:24px;min-width:0}",
      ".coleta-barra .fill.ouro{background:#c98a2d}",
      ".coleta-barra b{min-width:96px;text-align:right}",
      "#coleta-wrap table{width:100%;border-collapse:collapse;font-size:.92rem}",
      "#coleta-wrap th,#coleta-wrap td{border-bottom:1px solid #e2ebe8;padding:7px 8px;text-align:left;vertical-align:top}",
      ".coleta-scroll{overflow-x:auto}",
      ".coleta-lock{background:#fff8ec;border:1px solid #c98a2d;border-radius:14px;padding:22px;text-align:center}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function perguntaNova(tipo) {
    var opcoes = [];
    if (tipo === "unica" || tipo === "multipla") opcoes = ["Opção 1", "Opção 2"];
    if (tipo === "escala5") opcoes = ["Muito ruim", "Ruim", "Regular", "Bom", "Excelente"];
    if (tipo === "escala10") opcoes = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
    return { id: uid(), texto: "", tipo: tipo, opcoes: opcoes, obrigatoria: false };
  }

  /* ---------- telas ---------- */
  function telaBase(html) {
    css();
    var w = $("coleta-wrap");
    if (!w) return;
    w.innerHTML =
      "<h2>Coleta de Questionários</h2>" +
      '<p class="coleta-sub">Monte o questionário que você quiser — do zero ou a partir de um dos 765 modelos por segmento — ' +
      "colete por link, QR Code, WhatsApp e e-mail e veja os gráficos e a base em Excel aqui mesmo.</p>" +
      '<div id="coleta-msg"></div>' + html;
  }

  function telaBloqueada() {
    telaBase(
      '<div class="coleta-lock"><h3>Ferramenta dos planos Profissional e Empresarial</h3>' +
      "<p>A coleta de questionários faz parte das ferramentas do portal. " +
      (plano === "estudante"
        ? "No plano Estudante ela não está incluída."
        : "Sua assinatura atual não inclui esta ferramenta.") +
      '</p><p><a href="https://pesquisaaplicada.com.br/#planos">Ver os planos</a></p></div>'
    );
  }

  function statusSelo(s) {
    var rot = { rascunho: "Rascunho", aberta: "Coletando", encerrada: "Encerrada" }[s] || s;
    return '<span class="coleta-selo selo-' + esc(s) + '">' + esc(rot) + "</span>";
  }

  async function telaLista() {
    telaBase("<p>Carregando seus questionários…</p>");
    var q = await sb.from("coleta_questionarios")
      .select("id,slug,titulo,status,modelo_id,created_at,updated_at,perguntas")
      .order("created_at", { ascending: false });
    if (q.error) { telaBase(""); msg("Não foi possível carregar: " + q.error.message, true); return; }
    var lista = q.data || [];
    var contagens = {};
    if (lista.length) {
      var r = await sb.from("coleta_respostas").select("questionario_id");
      (r.data || []).forEach(function (x) {
        contagens[x.questionario_id] = (contagens[x.questionario_id] || 0) + 1;
      });
    }
    var html =
      '<div class="coleta-linha">' +
      '<button class="coleta-btn ouro" id="coleta-novo-zero">+ Novo questionário do zero</button>' +
      '<button class="coleta-btn" id="coleta-novo-modelo">+ Começar de um modelo (765)</button>' +
      "</div><h3>Meus questionários</h3>";
    if (!lista.length) {
      html += "<p>Você ainda não tem questionários. Crie o primeiro do zero ou a partir de um modelo por segmento.</p>";
    }
    lista.forEach(function (item) {
      html +=
        '<div class="coleta-card"><div class="coleta-linha"><div style="flex:3">' +
        "<b>" + esc(item.titulo) + "</b> " + statusSelo(item.status) +
        "<br><small>" + (item.perguntas || []).length + " perguntas · " +
        (contagens[item.id] || 0) + " respostas</small></div></div>" +
        '<button class="coleta-btn claro" data-editar="' + item.id + '">Editar</button>' +
        '<button class="coleta-btn claro" data-resultados="' + item.id + '">Resultados</button>' +
        (item.status === "aberta"
          ? '<button class="coleta-btn claro" data-compartilhar="' + item.id + '">Link, QR Code, WhatsApp e e-mail</button>'
          : "") +
        '<button class="coleta-btn claro" data-duplicar="' + item.id + '">Duplicar</button>' +
        '<button class="coleta-btn perigo" data-excluir="' + item.id + '">Excluir</button></div>';
    });
    telaBase(html);
    $("coleta-novo-zero").onclick = function () {
      atual = { titulo: "", descricao: "", status: "rascunho", perguntas: [perguntaNova("unica")], modelo_id: null };
      telaEditor();
    };
    $("coleta-novo-modelo").onclick = telaModelos;
    document.querySelectorAll("[data-editar]").forEach(function (b) {
      b.onclick = function () { abrirEditor(b.dataset.editar); };
    });
    document.querySelectorAll("[data-resultados]").forEach(function (b) {
      b.onclick = function () { telaResultados(b.dataset.resultados); };
    });
    document.querySelectorAll("[data-compartilhar]").forEach(function (b) {
      b.onclick = function () {
        var item = lista.filter(function (x) { return x.id === b.dataset.compartilhar; })[0];
        if (item) telaCompartilhar(item);
      };
    });
    document.querySelectorAll("[data-duplicar]").forEach(function (b) {
      b.onclick = async function () {
        var item = lista.filter(function (x) { return x.id === b.dataset.duplicar; })[0];
        if (!item) return;
        var ins = await sb.from("coleta_questionarios").insert({
          owner_id: usuario.id, owner_email: usuario.email, slug: novoSlug(),
          titulo: item.titulo + " (cópia)", status: "rascunho",
          perguntas: item.perguntas, modelo_id: item.modelo_id
        });
        if (ins.error) msg("Não foi possível duplicar: " + ins.error.message, true);
        else telaLista();
      };
    });
    document.querySelectorAll("[data-excluir]").forEach(function (b) {
      b.onclick = async function () {
        if (!confirm("Excluir este questionário e todas as respostas dele? Não tem volta.")) return;
        var del = await sb.from("coleta_questionarios").delete().eq("id", b.dataset.excluir);
        if (del.error) msg("Não foi possível excluir: " + del.error.message, true);
        else telaLista();
      };
    });
  }

  async function telaModelos() {
    telaBase("<p>Carregando os 765 modelos…</p>");
    var q = await sb.from("coleta_modelos").select("id,segmento,titulo")
      .order("segmento").order("titulo");
    if (q.error) { telaBase(""); msg("Modelos indisponíveis: " + q.error.message, true); return; }
    var modelos = q.data || [];
    var segmentos = [];
    modelos.forEach(function (m) { if (segmentos.indexOf(m.segmento) < 0) segmentos.push(m.segmento); });
    telaBase(
      '<button class="coleta-btn claro" id="coleta-voltar">← Voltar</button>' +
      "<h3>Começar de um modelo</h3>" +
      "<p>Escolha o segmento e o modelo. Ele abre editável: você muda o que quiser antes de coletar.</p>" +
      '<div class="coleta-linha"><select id="coleta-seg"><option value="">Todos os segmentos</option>' +
      segmentos.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + "</option>"; }).join("") +
      '</select><input type="text" id="coleta-busca" placeholder="Buscar pelo título…"></div>' +
      '<div id="coleta-modelos"></div>'
    );
    $("coleta-voltar").onclick = telaLista;
    function desenhar() {
      var seg = $("coleta-seg").value, busca = $("coleta-busca").value.toLowerCase();
      var filtrados = modelos.filter(function (m) {
        return (!seg || m.segmento === seg) &&
          (!busca || (m.titulo + " " + m.segmento).toLowerCase().indexOf(busca) >= 0);
      });
      $("coleta-modelos").innerHTML =
        "<p><small>" + filtrados.length + " modelos</small></p>" +
        filtrados.slice(0, 200).map(function (m) {
          return '<div class="coleta-card"><b>' + esc(m.titulo) + "</b><br><small>" +
            esc(m.segmento) + '</small><br><button class="coleta-btn ouro" data-modelo="' +
            esc(m.id) + '">Usar este modelo</button></div>';
        }).join("") +
        (filtrados.length > 200 ? "<p>Mostrando 200. Refine a busca para ver os demais.</p>" : "");
      document.querySelectorAll("[data-modelo]").forEach(function (b) {
        b.onclick = async function () {
          b.disabled = true;
          var um = await sb.from("coleta_modelos").select("*").eq("id", b.dataset.modelo).single();
          if (um.error) { msg("Não foi possível abrir o modelo: " + um.error.message, true); b.disabled = false; return; }
          atual = {
            titulo: um.data.titulo, descricao: "", status: "rascunho",
            modelo_id: um.data.id,
            perguntas: (um.data.perguntas || []).map(function (p) {
              return { id: uid(), texto: p.texto, tipo: p.tipo, opcoes: (p.opcoes || []).slice(), obrigatoria: !!p.obrigatoria };
            })
          };
          telaEditor();
        };
      });
    }
    $("coleta-seg").onchange = desenhar;
    $("coleta-busca").oninput = desenhar;
    desenhar();
  }

  async function abrirEditor(id) {
    var q = await sb.from("coleta_questionarios").select("*").eq("id", id).single();
    if (q.error) { msg("Não foi possível abrir: " + q.error.message, true); return; }
    atual = q.data;
    atual.perguntas = atual.perguntas || [];
    telaEditor();
  }

  function coletarEditor() {
    atual.titulo = $("coleta-titulo").value.trim();
    atual.descricao = $("coleta-descricao").value.trim();
    atual.perguntas.forEach(function (p, i) {
      p.texto = $("coleta-p-texto-" + i).value.trim();
      p.tipo = $("coleta-p-tipo-" + i).value;
      p.obrigatoria = $("coleta-p-obrig-" + i).checked;
      var op = $("coleta-p-opcoes-" + i);
      if (op) {
        p.opcoes = op.value.split("\n").map(function (s) { return s.trim(); })
          .filter(function (s) { return s; });
      }
      if (p.tipo === "escala10") p.opcoes = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
      if (p.tipo === "texto") p.opcoes = [];
    });
  }

  function telaEditor() {
    var html =
      '<button class="coleta-btn claro" id="coleta-voltar">← Meus questionários</button> ' +
      statusSelo(atual.status) +
      "<h3>" + (atual.id ? "Editar questionário" : "Novo questionário") + "</h3>" +
      '<label>Título<input type="text" id="coleta-titulo" value="' + esc(atual.titulo) + '" placeholder="Ex.: Satisfação dos clientes da loja"></label>' +
      '<label>Descrição para quem responde (opcional)<textarea id="coleta-descricao" rows="2">' + esc(atual.descricao || "") + "</textarea></label>";
    atual.perguntas.forEach(function (p, i) {
      var comOpcoes = p.tipo === "unica" || p.tipo === "multipla" || p.tipo === "escala5";
      html +=
        '<div class="coleta-pergunta"><b>Pergunta ' + (i + 1) + "</b>" +
        '<input type="text" id="coleta-p-texto-' + i + '" value="' + esc(p.texto) + '" placeholder="Escreva a pergunta">' +
        '<div class="coleta-linha"><select id="coleta-p-tipo-' + i + '">' +
        Object.keys(TIPOS).map(function (t) {
          return '<option value="' + t + '"' + (p.tipo === t ? " selected" : "") + ">" + TIPOS[t] + "</option>";
        }).join("") + "</select>" +
        '<label style="flex:0 0 auto"><input type="checkbox" id="coleta-p-obrig-' + i + '"' +
        (p.obrigatoria ? " checked" : "") + "> Obrigatória</label></div>" +
        (comOpcoes
          ? '<label><small>Opções, uma por linha' +
            (p.tipo === "escala5" ? " (os 5 rótulos da escala, do menor para o maior)" : "") +
            '</small><textarea id="coleta-p-opcoes-' + i + '" rows="5">' +
            esc((p.opcoes || []).join("\n")) + "</textarea></label>"
          : "") +
        '<div><button class="coleta-mini" data-sobe="' + i + '">↑ Subir</button>' +
        '<button class="coleta-mini" data-desce="' + i + '">↓ Descer</button>' +
        '<button class="coleta-mini" data-dup="' + i + '">Duplicar</button>' +
        '<button class="coleta-mini" data-del="' + i + '">Apagar</button></div></div>';
    });
    html +=
      "<h3>Adicionar pergunta</h3>" +
      Object.keys(TIPOS).map(function (t) {
        return '<button class="coleta-btn claro" data-add="' + t + '">+ ' + TIPOS[t] + "</button>";
      }).join("") +
      '<div style="margin-top:22px">' +
      '<button class="coleta-btn" id="coleta-salvar">Salvar</button>' +
      (atual.status !== "aberta"
        ? '<button class="coleta-btn ouro" id="coleta-abrir">Salvar e abrir a coleta</button>'
        : '<button class="coleta-btn ouro" id="coleta-encerrar">Encerrar a coleta</button>' +
          '<button class="coleta-btn claro" id="coleta-share">Link, QR Code, WhatsApp e e-mail</button>') +
      (atual.id ? '<button class="coleta-btn claro" id="coleta-resultados">Resultados</button>' : "") +
      "</div>" +
      (atual.status === "aberta"
        ? "<p><small>A coleta está aberta. Se você editar perguntas agora, quem responder depois vê a versão nova.</small></p>"
        : "");
    telaBase(html);
    $("coleta-voltar").onclick = telaLista;
    atual.perguntas.forEach(function (p, i) {
      $("coleta-p-tipo-" + i).onchange = function () { coletarEditor(); telaEditor(); };
    });
    document.querySelectorAll("[data-add]").forEach(function (b) {
      b.onclick = function () { coletarEditor(); atual.perguntas.push(perguntaNova(b.dataset.add)); telaEditor(); };
    });
    document.querySelectorAll("[data-del]").forEach(function (b) {
      b.onclick = function () { coletarEditor(); atual.perguntas.splice(+b.dataset.del, 1); telaEditor(); };
    });
    document.querySelectorAll("[data-dup]").forEach(function (b) {
      b.onclick = function () {
        coletarEditor();
        var copia = JSON.parse(JSON.stringify(atual.perguntas[+b.dataset.dup]));
        copia.id = uid();
        atual.perguntas.splice(+b.dataset.dup + 1, 0, copia);
        telaEditor();
      };
    });
    document.querySelectorAll("[data-sobe]").forEach(function (b) {
      b.onclick = function () {
        coletarEditor(); var i = +b.dataset.sobe;
        if (i > 0) { var t = atual.perguntas[i - 1]; atual.perguntas[i - 1] = atual.perguntas[i]; atual.perguntas[i] = t; }
        telaEditor();
      };
    });
    document.querySelectorAll("[data-desce]").forEach(function (b) {
      b.onclick = function () {
        coletarEditor(); var i = +b.dataset.desce;
        if (i < atual.perguntas.length - 1) { var t = atual.perguntas[i + 1]; atual.perguntas[i + 1] = atual.perguntas[i]; atual.perguntas[i] = t; }
        telaEditor();
      };
    });
    $("coleta-salvar").onclick = function () { salvar(atual.status); };
    var abrir = $("coleta-abrir");
    if (abrir) abrir.onclick = function () { salvar("aberta"); };
    var enc = $("coleta-encerrar");
    if (enc) enc.onclick = function () { salvar("encerrada"); };
    var share = $("coleta-share");
    if (share) share.onclick = function () { telaCompartilhar(atual); };
    var res = $("coleta-resultados");
    if (res) res.onclick = function () { telaResultados(atual.id); };
  }

  function validar() {
    if (!atual.titulo) return "Dê um título ao questionário.";
    if (!atual.perguntas.length) return "Adicione pelo menos uma pergunta.";
    for (var i = 0; i < atual.perguntas.length; i++) {
      var p = atual.perguntas[i];
      if (!p.texto) return "A pergunta " + (i + 1) + " está sem texto.";
      if ((p.tipo === "unica" || p.tipo === "multipla") && p.opcoes.length < 2)
        return "A pergunta " + (i + 1) + " precisa de pelo menos 2 opções.";
      if (p.tipo === "escala5" && p.opcoes.length !== 5)
        return "A pergunta " + (i + 1) + " é escala de 1 a 5 e precisa de exatamente 5 rótulos.";
    }
    return "";
  }

  async function salvar(novoStatus) {
    coletarEditor();
    var erro = validar();
    if (erro) { msg(erro, true); window.scrollTo(0, 0); return; }
    var dados = {
      titulo: atual.titulo, descricao: atual.descricao,
      perguntas: atual.perguntas, modelo_id: atual.modelo_id || null,
      status: novoStatus
    };
    if (novoStatus === "aberta" && atual.status !== "aberta") dados.aberta_em = new Date().toISOString();
    if (novoStatus === "encerrada") dados.encerrada_em = new Date().toISOString();
    var r;
    if (atual.id) {
      r = await sb.from("coleta_questionarios").update(dados).eq("id", atual.id).select().single();
    } else {
      dados.owner_id = usuario.id;
      dados.owner_email = usuario.email;
      dados.slug = novoSlug();
      r = await sb.from("coleta_questionarios").insert(dados).select().single();
    }
    if (r.error) { msg("Não foi possível salvar: " + r.error.message, true); return; }
    atual = r.data;
    if (novoStatus === "aberta") telaCompartilhar(atual);
    else { telaEditor(); msg("Salvo."); }
  }

  function telaCompartilhar(q) {
    var link = linkPublico(q);
    var textoWhats = encodeURIComponent(
      "Olá! Pode responder a esta pesquisa rápida? " + q.titulo + " — é só abrir este link: " + link + " Obrigado!"
    );
    var assuntoEmail = encodeURIComponent("Pesquisa rápida: " + q.titulo);
    var corpoEmail = encodeURIComponent(
      "Olá!\n\nPode responder a esta pesquisa rápida? " + q.titulo +
      "\n\nÉ só abrir este link e responder: " + link +
      "\n\nLeva poucos minutos. Obrigado pela ajuda!"
    );
    var linkEmail = "mailto:?subject=" + assuntoEmail + "&body=" + corpoEmail;
    telaBase(
      '<button class="coleta-btn claro" id="coleta-voltar">← Meus questionários</button>' +
      "<h3>Coleta aberta: " + esc(q.titulo) + "</h3>" +
      "<p>Quem tiver o link responde sem precisar de conta. As respostas caem direto nos Resultados.</p>" +
      '<label>Link da pesquisa<input type="text" id="coleta-link" readonly value="' + esc(link) + '"></label>' +
      '<button class="coleta-btn" id="coleta-copiar">Copiar link</button>' +
      '<a class="coleta-btn ouro" style="text-decoration:none;display:inline-block" target="_blank" rel="noopener" href="https://wa.me/?text=' +
      textoWhats + '">Enviar pelo WhatsApp</a>' +
      '<a class="coleta-btn claro" style="text-decoration:none;display:inline-block" href="' +
      esc(linkEmail) + '">Enviar por e-mail</a>' +
      "<p><small>O botão de e-mail abre o seu próprio e-mail já com assunto e texto prontos: " +
      "você escolhe os destinatários da sua lista, edita o que quiser e envia. " +
      "O portal não envia e-mail por você.</small></p>" +
      '<div class="coleta-card" style="text-align:center"><h3>QR Code</h3>' +
      '<canvas id="coleta-qr" width="260" height="260"></canvas>' +
      '<br><button class="coleta-btn claro" id="coleta-qr-baixar">Baixar QR Code (PNG)</button>' +
      "<p><small>Imprima e cole no balcão, na mesa ou na embalagem.</small></p></div>" +
      '<button class="coleta-btn claro" id="coleta-resultados">Ver resultados</button>'
    );
    $("coleta-voltar").onclick = telaLista;
    $("coleta-resultados").onclick = function () { telaResultados(q.id); };
    $("coleta-copiar").onclick = async function () {
      try { await navigator.clipboard.writeText(link); msg("Link copiado."); }
      catch (e) { $("coleta-link").select(); document.execCommand("copy"); msg("Link copiado."); }
    };
    var canvas = $("coleta-qr");
    if (window.QRCode && window.QRCode.toCanvas) {
      window.QRCode.toCanvas(canvas, link, { width: 260, margin: 2 }, function (err) {
        if (err) msg("QR Code indisponível agora; use o link acima.", true);
      });
    } else {
      msg("QR Code indisponível agora; use o link acima.", true);
    }
    $("coleta-qr-baixar").onclick = function () {
      var a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = "qr-" + q.slug + ".png";
      a.click();
    };
  }

  /* ---------- resultados ---------- */
  function valorNumerico(p, v) {
    if (p.tipo === "escala10") { var n = Number(v); return isNaN(n) ? null : n; }
    if (p.tipo === "escala5") {
      var i = (p.opcoes || []).indexOf(v);
      return i >= 0 ? i + 1 : null;
    }
    return null;
  }
  function media(valores) {
    if (!valores.length) return null;
    return valores.reduce(function (a, b) { return a + b; }, 0) / valores.length;
  }
  function fmt(n, casas) {
    return n == null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
  }

  async function telaResultados(id) {
    telaBase("<p>Carregando resultados…</p>");
    var q = await sb.from("coleta_questionarios").select("*").eq("id", id).single();
    if (q.error) { telaBase(""); msg("Não foi possível abrir: " + q.error.message, true); return; }
    atual = q.data;
    var r = await sb.from("coleta_respostas").select("id,respostas,created_at")
      .eq("questionario_id", id).order("created_at", { ascending: false });
    if (r.error) { telaBase(""); msg("Não foi possível ler as respostas: " + r.error.message, true); return; }
    respostasCache = r.data || [];
    filtroCorte = { campo: "", valor: "" };
    desenharResultados();
  }

  function desenharResultados() {
    var perguntas = atual.perguntas || [];
    var sexo = perguntas.filter(function (p) { return /qual é o seu sexo/i.test(p.texto); })[0];
    var prof = perguntas.filter(function (p) { return /profissão|ocupação principal/i.test(p.texto); })[0];
    var filtradas = respostasCache.filter(function (r) {
      if (!filtroCorte.campo || !filtroCorte.valor) return true;
      return String(r.respostas[filtroCorte.campo] || "") === filtroCorte.valor;
    });
    var html =
      '<button class="coleta-btn claro" id="coleta-voltar">← Meus questionários</button>' +
      "<h3>Resultados: " + esc(atual.titulo) + "</h3> " + statusSelo(atual.status) +
      "<p><b>" + respostasCache.length + " respostas</b>" +
      (filtradas.length !== respostasCache.length ? " · mostrando " + filtradas.length + " no corte escolhido" : "") +
      "</p>";
    if (sexo || prof) {
      html += '<div class="coleta-linha">';
      [sexo, prof].forEach(function (campo) {
        if (!campo) return;
        var valores = [];
        respostasCache.forEach(function (r) {
          var v = r.respostas[campo.id];
          if (v && valores.indexOf(String(v)) < 0) valores.push(String(v));
        });
        html += '<label><small>Cortar por: ' + esc(campo.texto) + '</small><select data-corte="' + campo.id + '">' +
          '<option value="">Todos</option>' +
          valores.map(function (v) {
            return '<option value="' + esc(v) + '"' +
              (filtroCorte.campo === campo.id && filtroCorte.valor === v ? " selected" : "") +
              ">" + esc(v) + "</option>";
          }).join("") + "</select></label>";
      });
      html += "</div>";
    }
    html +=
      '<button class="coleta-btn ouro" id="coleta-csv">Baixar base em Excel (CSV)</button>' +
      '<button class="coleta-btn claro" id="coleta-editar">Editar questionário</button>';

    perguntas.forEach(function (p, idx) {
      html += '<div class="coleta-card"><b>' + (idx + 1) + ". " + esc(p.texto) + "</b>" +
        "<br><small>" + TIPOS[p.tipo] + "</small>";
      var valores = filtradas.map(function (r) { return r.respostas[p.id]; })
        .filter(function (v) { return v !== undefined && v !== null && v !== ""; });
      if (!valores.length) { html += "<p>Sem respostas ainda.</p></div>"; return; }
      if (p.tipo === "texto") {
        html += "<ul>" + valores.slice(0, 50).map(function (v) {
          return "<li>" + esc(v) + "</li>";
        }).join("") + "</ul>" +
          (valores.length > 50 ? "<p><small>Mostrando 50 de " + valores.length + ". A base completa vai no Excel.</small></p>" : "");
      } else {
        var contagem = {};
        valores.forEach(function (v) {
          (Array.isArray(v) ? v : [v]).forEach(function (item) {
            contagem[item] = (contagem[item] || 0) + 1;
          });
        });
        var ordem = (p.opcoes || []).filter(function (o) { return contagem[o]; });
        Object.keys(contagem).forEach(function (k) { if (ordem.indexOf(k) < 0) ordem.push(k); });
        var total = valores.length;
        var max = Math.max.apply(null, ordem.map(function (o) { return contagem[o]; }).concat([1]));
        html += ordem.map(function (o) {
          var c = contagem[o], pct = Math.round(c / total * 100);
          return '<div class="coleta-barra"><span class="rot">' + esc(o) + '</span>' +
            '<span class="trilho"><span class="fill" style="display:block;width:' +
            Math.round(c / max * 100) + '%"></span></span><b>' + c + " (" + pct + "%)</b></div>";
        }).join("");
        if (p.tipo === "escala5" || p.tipo === "escala10") {
          var nums = valores.map(function (v) { return valorNumerico(p, v); })
            .filter(function (n) { return n != null; });
          html += "<p><b>Média: " + fmt(media(nums), 2) + "</b> (" + nums.length + " respostas)</p>";
          if (p.tipo === "escala10" && nums.length) {
            var prom = nums.filter(function (n) { return n >= 9; }).length;
            var detr = nums.filter(function (n) { return n <= 6; }).length;
            var nps = Math.round((prom - detr) / nums.length * 100);
            html += "<p><b>NPS: " + nps + "</b> · promotores (9–10): " + prom +
              " · neutros (7–8): " + (nums.length - prom - detr) + " · detratores (0–6): " + detr + "</p>";
          }
          [sexo, prof].forEach(function (campo) {
            if (!campo || campo.id === p.id) return;
            var grupos = {};
            respostasCache.forEach(function (r) {
              var g = r.respostas[campo.id], n = valorNumerico(p, r.respostas[p.id]);
              if (g && n != null) (grupos[g] = grupos[g] || []).push(n);
            });
            var chaves = Object.keys(grupos);
            if (chaves.length > 1) {
              html += "<p><small>Média por " + esc(campo.texto.replace(/\?$/, "").toLowerCase()) + ": " +
                chaves.map(function (g) {
                  return esc(g) + " <b>" + fmt(media(grupos[g]), 2) + "</b> (n=" + grupos[g].length + ")";
                }).join(" · ") + "</small></p>";
            }
          });
        }
      }
      html += "</div>";
    });

    if (respostasCache.length) {
      html += "<h3>Respostas recebidas</h3><div class=\"coleta-scroll\"><table><tr><th>Data</th>" +
        perguntas.map(function (p) { return "<th>" + esc(p.texto) + "</th>"; }).join("") + "</tr>" +
        respostasCache.slice(0, 100).map(function (r) {
          return "<tr><td>" + new Date(r.created_at).toLocaleString("pt-BR") + "</td>" +
            perguntas.map(function (p) {
              var v = r.respostas[p.id];
              return "<td>" + esc(Array.isArray(v) ? v.join(", ") : (v == null ? "" : v)) + "</td>";
            }).join("") + "</tr>";
        }).join("") + "</table></div>" +
        (respostasCache.length > 100 ? "<p><small>Mostrando as 100 mais recentes. A base completa vai no Excel.</small></p>" : "");
    }
    telaBase(html);
    $("coleta-voltar").onclick = telaLista;
    $("coleta-editar").onclick = function () { telaEditor(); };
    $("coleta-csv").onclick = baixarCSV;
    document.querySelectorAll("[data-corte]").forEach(function (sel) {
      sel.onchange = function () {
        filtroCorte = { campo: sel.dataset.corte, valor: sel.value };
        desenharResultados();
      };
    });
  }

  function baixarCSV() {
    var perguntas = atual.perguntas || [];
    function celula(v) {
      var s = Array.isArray(v) ? v.join(" | ") : String(v == null ? "" : v);
      return '"' + s.replace(/"/g, '""') + '"';
    }
    var linhas = [["Data"].concat(perguntas.map(function (p) { return p.texto; })).map(celula).join(";")];
    respostasCache.slice().reverse().forEach(function (r) {
      linhas.push([new Date(r.created_at).toLocaleString("pt-BR")]
        .concat(perguntas.map(function (p) { return r.respostas[p.id]; }))
        .map(celula).join(";"));
    });
    var blob = new Blob(["\ufeff" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "respostas-" + atual.slug + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ---------- entrada ---------- */
  var iniciado = false;
  async function iniciar() {
    css();
    if (!window.supabase) { telaBase(""); msg("Ferramenta indisponível agora. Recarregue a página.", true); return; }
    if (!sb) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON);
    var sessao = await sb.auth.getSession();
    usuario = sessao.data.session ? sessao.data.session.user : null;
    if (!usuario) {
      telaBase("<p>Entre com sua conta de assinante para usar a coleta.</p>");
      return;
    }
    var r = await sb.rpc("coleta_plano_atual");
    plano = r.error ? null : r.data;
    if (["profissional", "empresarial", "admin"].indexOf(plano) < 0) { telaBloqueada(); return; }
    iniciado = true;
    await telaLista();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.querySelector('[data-area="coleta"]');
    if (btn) btn.addEventListener("click", function () { iniciar(); });
  });
  window.__coletaIniciar = iniciar;
})();
