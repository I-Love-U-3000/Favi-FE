"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { useAuth } from "@/components/AuthProvider";
import { Link } from "@/i18n/routing";
import { tasteAPI, type TasteProfile } from "@/lib/api/tasteAPI";
import { tasteErrorKey } from "@/lib/tasteError";

export default function AddToTasteButton({ postId }: { postId: string }) {
  const t = useTranslations("Taste");
  const { requireAuth } = useAuth();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<TasteProfile | null>(null);
  const [visible, setVisible] = useState(false);
  const [target, setTarget] = useState("");
  const [nearest, setNearest] = useState<string | null>(null);
  const [addedId, setAddedId] = useState("");
  const busy = useRef(false);
  const open = async () => {
    if (busy.current || !requireAuth()) return;
    busy.current = true;
    setSaving(true);
    setMessage(null);
    setProfile(null);
    setVisible(true);
    try {
      const [value, match] = await Promise.all([tasteAPI.getProfile(), tasteAPI.match([postId])]);
      setProfile(value);
      setNearest(match.clusterId);
      setTarget(match.clusterId && match.similarity >= match.threshold && value.clusters.some(c => c.id === match.clusterId && !c.locked) ? match.clusterId : "");
    } catch (error) { setMessage(tasteErrorKey(error)); }
    finally { busy.current = false; setSaving(false); }
  };
  const add = async () => {
    if (busy.current || !profile || (!target && profile.clusters.length >= 5)) return;
    busy.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const updated = await (target ? tasteAPI.addImages(target, [postId]) : tasteAPI.fromImages([postId]));
      const id = target || updated.clusters.find(c => !profile.clusters.some(old => old.id === c.id))?.id;
      setAddedId(id || "");
      setMessage("added");
      setVisible(false);
    } catch (error) { setMessage(tasteErrorKey(error)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <div className="space-y-2">
    <Button text label={t("addImage")} loading={saving} disabled={saving || message === "added"} onClick={open} />
    {!visible && message && <p role={message === "added" ? "status" : "alert"}>{t(message)} <Link className="underline" href={addedId ? `/taste#cluster-${addedId}` : "/taste"}>{t("title")}</Link></p>}
    <Dialog visible={visible} header={t("addImage")} modal closable={!saving} onHide={() => { if (!saving) setVisible(false); }} style={{ width: "28rem", maxWidth: "95vw" }}>
      {saving && !profile && <p role="status">{t("loading")}</p>}
      {message && <p role="alert">{t(message)}</p>}
      {profile && <fieldset className="space-y-3" disabled={saving}>
        <legend>{t("destination")}</legend>
        {profile.clusters.map(cluster => <label key={cluster.id} className="block" title={cluster.locked ? t("locked") : undefined}>
          <input type="radio" name="post-taste-target" value={cluster.id} checked={target === cluster.id} disabled={cluster.locked} onChange={() => setTarget(cluster.id)} /> {cluster.label || t("unnamed")} {cluster.locked && <i className="pi pi-lock" aria-hidden="true" />} {nearest === cluster.id && <span>{t("nearest")}</span>}
        </label>)}
        <label className="block"><input type="radio" name="post-taste-target" value="" checked={!target} disabled={profile.clusters.length >= 5} onChange={() => setTarget("")} /> {t("newFromImage")}</label>
        {profile.clusters.length >= 5 && <p>{t("full")}</p>}
      </fieldset>}
      <div className="flex gap-2 mt-4">
        <Button label={t("confirm")} loading={saving} disabled={saving || !profile || (!target && profile.clusters.length >= 5)} onClick={add} />
        <Button text label={t("cancel")} disabled={saving} onClick={() => setVisible(false)} />
      </div>
    </Dialog>
  </div>;
}
