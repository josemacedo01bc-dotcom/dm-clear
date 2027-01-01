(() => {
  const { findByProps, findByStoreName } = vendetta.metro;
  const { React, ReactNative: RN } = vendetta.metro.common;
  const { showToast } = vendetta.ui.toasts;
  const { showConfirmationAlert } = vendetta.ui.alerts;
  let running = false, stop = false, lines = [], status = "Pronto", refresh = null;
  const DELAY = 5000; // intervalo conservador entre exclusões
  const log = m => { lines = [new Date().toLocaleTimeString() + "  " + m, ...lines].slice(0, 40); refresh?.(); };
  const setStatus = s => { status = s; refresh?.(); };
  const sleep = async ms => { for (let t = 0; t < ms && !stop; t += 100) await new Promise(r => setTimeout(r, 100)); };

  async function req(method, url) {
    const http = findByProps("getAPIBaseURL", "del");
    if (!http) throw new Error("Cliente HTTP não encontrado");
    try {
      return await http[method === "DELETE" ? "del" : "get"]({ url });
    } catch (e) {
      if (e?.status === 429) throw new Error("Discord aplicou limite de requisições. A operação foi interrompida; tente novamente mais tarde.");
      throw e;
    }
  }

  async function purgeCurrentDM(channelId, name) {
    const me = findByStoreName("UserStore").getCurrentUser().id;
    let before = "", deleted = 0, failed = 0;
    while (!stop) {
      const res = await req("GET", `/channels/${channelId}/messages?limit=50${before}`);
      const msgs = res?.body || [];
      if (!Array.isArray(msgs) || msgs.length === 0) break;
      for (const m of msgs) {
        if (stop) break;
        // Só considera mensagens escritas pela própria conta.
        if (m.author?.id !== me || m.type !== 0) continue;
        try {
          await req("DELETE", `/channels/${channelId}/messages/${m.id}`);
          deleted++;
          setStatus(`${name}: ${deleted} excluída(s)`);
          await sleep(DELAY);
        } catch (e) {
          failed++;
          log("Interrompido: " + (e?.message || e?.status || "erro"));
          throw e;
        }
      }
      if (msgs.length < 50) break;
      before = "&before=" + msgs[msgs.length - 1].id;
      await sleep(DELAY);
    }
    log(`${name}: ${deleted} excluída(s), ${failed} falha(s)`);
  }

  function start() {
    if (running) return showToast("Já existe uma tarefa em andamento");
    const id = findByStoreName("SelectedChannelStore").getChannelId();
    const ch = findByStoreName("ChannelStore").getChannel(id);
    if (ch?.type !== 1) return showToast("Abra uma DM individual primeiro");
    const recipient = ch.recipients?.[0];
    const user = recipient && findByStoreName("UserStore").getUser(recipient.id);
    const name = "@" + (user?.username || recipient?.id || "DM atual");
    showConfirmationAlert({
      title: "Limpar somente esta DM?",
      content: `Serão excluídas apenas mensagens suas em ${name}, uma por vez, com intervalo de 5 segundos. Mensagens da outra pessoa não serão tocadas. A exclusão é permanente. O Discord pode limitar ou restringir automações.`,
      confirmText: "Iniciar", cancelText: "Cancelar",
      onConfirm: async () => {
        if (running) return;
        running = true; stop = false; log("Iniciando na DM atual: " + name);
        try { await purgeCurrentDM(id, name); setStatus(stop ? "Parado" : "Concluído"); }
        catch (e) { setStatus("Interrompido"); log("Erro: " + (e?.message || e?.status || "erro")); }
        finally { running = false; }
      }
    });
  }

  function Settings() {
    const [, set] = React.useState(0);
    React.useEffect(() => { refresh = () => set(n => n + 1); return () => { refresh = null; }; }, []);
    const h = React.createElement;
    const text = (t, style) => h(RN.Text, { style: { color: "#dbdee1", ...style } }, t);
    const button = (label, onPress, color) => h(RN.TouchableOpacity,
      { onPress, style: { backgroundColor: color || "#5865f2", padding: 14, borderRadius: 10, marginBottom: 8, alignItems: "center" } },
      text(label, { color: "#fff", fontWeight: "700" }));
    return h(RN.ScrollView, { contentContainerStyle: { padding: 16, paddingBottom: 60 } },
      text("DM Cleaner — modo limitado", { fontSize: 18, fontWeight: "700", marginBottom: 10 }),
      text("Funciona apenas na DM individual que estiver aberta. Não fecha DMs, não remove amizades e não sai de servidores.", { marginBottom: 12 }),
      text("A ferramenta só seleciona mensagens enviadas pela sua própria conta. Intervalo de 5 segundos entre exclusões. Use PARAR para interromper.", { marginBottom: 14 }),
      button("LIMPAR SOMENTE A DM ATUAL", start, "#da373c"),
      button("PARAR", () => { stop = true; setStatus("Parando..."); }, "#d98200"),
      text(status, { textAlign: "center", marginVertical: 10, fontWeight: "700" }),
      text(lines.join("\n"), { fontSize: 12 }));
  }
  return { onLoad() {}, onUnload() { stop = true; }, settings: Settings };
})();
