function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function suportePushDisponivel() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function registrarServiceWorker() {
  if (!suportePushDisponivel()) return null;
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  return registration;
}

export async function obterSubscriptionAtual() {
  if (!suportePushDisponivel()) return null;
  const registration = await registrarServiceWorker();
  return registration.pushManager.getSubscription();
}

export async function ativarPushNoAparelho(usuarioId) {
  if (!suportePushDisponivel()) {
    throw new Error('Este navegador não suporta notificações Push.');
  }

  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') {
    throw new Error('Permissão de notificação bloqueada no navegador.');
  }

  const registration = await registrarServiceWorker();

  const resKey = await fetch('/api/push/vapid-public-key');
  const { publicKey, error } = await resKey.json();
  if (!resKey.ok || !publicKey) {
    throw new Error(error || 'Não foi possível obter a chave de notificação.');
  }

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }

  const resSave = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      usuario_id: usuarioId,
      subscription: subscription.toJSON(),
      dispositivo_info: navigator.userAgent.slice(0, 140)
    })
  });

  if (!resSave.ok) {
    const errData = await resSave.json();
    throw new Error(errData.error || 'Falha ao vincular aparelho no servidor.');
  }

  return subscription;
}

export async function consultarStatusPush(usuarioId) {
  try {
    const subscription = await obterSubscriptionAtual();
    if (!subscription || !usuarioId) {
      return { inscrito: false, modo_folga: false, folga_ate: null };
    }

    const res = await fetch('/api/push/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        usuario_id: usuarioId,
        endpoint: subscription.endpoint
      })
    });
    if (!res.ok) return { inscrito: false, modo_folga: false, folga_ate: null };
    return await res.json();
  } catch (_) {
    return { inscrito: false, modo_folga: false, folga_ate: null };
  }
}

export async function alterarModoFolga(usuarioId, modoFolga, horasPausa = null) {
  const subscription = await obterSubscriptionAtual();
  if (!subscription) {
    throw new Error('Ative as notificações neste aparelho primeiro.');
  }

  const res = await fetch('/api/push/modo-folga', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      usuario_id: usuarioId,
      endpoint: subscription.endpoint,
      modo_folga: modoFolga,
      horas_pausa: horasPausa
    })
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erro ao alterar Modo Folga.');
  return data;
}

export function tocarAlarmeSonoro(urgente = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const agora = ctx.currentTime;

    const tocarTom = (freq, inicio, duracao, tipo = 'square') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tipo;
      osc.frequency.setValueAtTime(freq, inicio);

      gain.gain.setValueAtTime(0.001, inicio);
      gain.gain.exponentialRampToValueAtTime(0.95, inicio + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, inicio + duracao);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(inicio);
      osc.stop(inicio + duracao + 0.03);
    };

    if (urgente) {
      for (let i = 0; i < 6; i++) {
        const t = agora + i * 0.32;
        tocarTom(i % 2 === 0 ? 960 : 720, t, 0.28, 'sawtooth');
      }
    } else {
      tocarTom(880, agora, 0.18, 'square');
      tocarTom(1175, agora + 0.24, 0.28, 'square');
    }
  } catch (err) {
    console.warn('Áudio bloqueado antes de interação do usuário:', err);
  }
}
