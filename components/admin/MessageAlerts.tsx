"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { removePushSubscription, savePushSubscription } from "@/app/admin/messages/actions";
import { Notice, Panel } from "@/components/admin/AdminUi";
import { labelClass, secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";

const VOLUME_KEY = "cvav-alertes-volume";
const readVolume = () => { const saved = localStorage.getItem(VOLUME_KEY); return saved === null ? 70 : Math.min(100, Math.max(0, Number(saved) || 0)); };

/** Deux notes brèves, sans fichier audio. Le navigateur interdit le son avant le premier clic dans la page. */
function playChime(volume: number) {
  if (!volume || navigator.userActivation?.hasBeenActive === false) return;
  const audio = new AudioContext();
  [880, 1175].forEach((frequency, index) => {
    const start = audio.currentTime + index * 0.18;
    const note = audio.createOscillator();
    const gain = audio.createGain();
    note.frequency.value = frequency;
    gain.gain.setValueAtTime(volume / 100, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
    note.connect(gain).connect(audio.destination);
    note.start(start);
    note.stop(start + 0.6);
    if (index === 1) note.onended = () => void audio.close();
  });
}

/** Sur toutes les pages du panel : à l'arrivée d'un message, met le compteur à jour et sonne. */
export function MessageChime() {
  const router = useRouter();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const receive = (event: MessageEvent) => {
      if (event.data?.type !== "nouveau-message") return;
      if (event.data.sound) playChime(readVolume());
      router.refresh();
    };
    navigator.serviceWorker.addEventListener("message", receive);
    return () => navigator.serviceWorker.removeEventListener("message", receive);
  }, [router]);
  return null;
}

type Status = "loading" | "unsupported" | "blocked" | "off" | "on";

const currentSubscription = async () => (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();

/** Réglage propre à cet appareil : chaque téléphone ou ordinateur s'abonne lui-même. */
export function MessageAlerts({ publicKey }: { publicKey?: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [volume, setVolume] = useState(70);

  useEffect(() => {
    void (async () => {
      setVolume(readVolume());
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return setStatus("unsupported");
      if (Notification.permission === "denied") return setStatus("blocked");
      const subscription = await currentSubscription();
      // Enregistré de nouveau : l'appareil a pu servir à un autre administrateur entre-temps.
      setStatus(subscription && await savePushSubscription(subscription.endpoint) ? "on" : "off");
    })().catch(() => setStatus("off"));
  }, []);

  async function change(work: () => Promise<Status>) {
    setPending(true);
    setFailed(false);
    try { setStatus(await work()); } catch { setFailed(true); }
    setPending(false);
  }

  const activate = () => change(async () => {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
    await navigator.serviceWorker.register("/sw.js");
    const { pushManager } = await navigator.serviceWorker.ready;
    await (await pushManager.getSubscription())?.unsubscribe();
    const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    if (await savePushSubscription(subscription.endpoint)) return "on";
    await subscription.unsubscribe();
    throw new Error("push_not_saved");
  });

  const deactivate = () => change(async () => {
    const subscription = await currentSubscription();
    if (subscription) {
      await removePushSubscription(subscription.endpoint);
      await subscription.unsubscribe();
    }
    return "off";
  });

  function changeVolume(value: number) {
    setVolume(value);
    localStorage.setItem(VOLUME_KEY, String(value));
  }

  return (
    <Panel id="alertes" title="Être prévenu" intro="Une notification s’affiche sur cet appareil à chaque nouveau message, même quand le site est fermé." shape="c">
      <div className="grid gap-4 text-[15px] leading-6 text-marine-950" aria-busy={pending || status === "loading"}>
        {!publicKey ? <Notice>Les notifications ne sont pas encore configurées sur le serveur.</Notice>
          : status === "unsupported" ? <Notice>Ce navigateur ne reçoit pas les notifications. Sur iPhone ou iPad, touchez « Partager », puis « Sur l’écran d’accueil », et ouvrez le site depuis cette icône.</Notice>
          : status === "blocked" ? <Notice>Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur, puis rechargez la page.</Notice>
          : status === "on" ? (
            <>
              <p role="status" className="font-semibold">Les notifications sont activées sur cet appareil.</p>
              <div className="max-w-sm">
                <label htmlFor="alertes-volume" className={labelClass}>Volume du son quand le site est ouvert : {volume ? `${volume} %` : "coupé"}</label>
                <input id="alertes-volume" type="range" min={0} max={100} step={10} value={volume} onChange={(event) => changeVolume(Number(event.target.value))} className="mt-1 h-11 w-full accent-marine-900" />
                <p>Quand le site est fermé, le son est celui des notifications de votre appareil.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => playChime(volume)} disabled={!volume} className={secondaryButtonClass}>Écouter le son</button>
                <button type="button" onClick={deactivate} disabled={pending} className={secondaryButtonClass}>Désactiver sur cet appareil</button>
              </div>
            </>
          ) : <div><button type="button" onClick={activate} disabled={pending || status === "loading"} className={toolButtonClass}>{pending ? "Activation…" : "Activer les notifications"}</button></div>}
        {failed && <Notice tone="error">Le réglage n’a pas pu être enregistré. Vérifiez la connexion, puis réessayez.</Notice>}
      </div>
    </Panel>
  );
}
