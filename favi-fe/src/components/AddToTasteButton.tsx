"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "primereact/button";
import { useAuth } from "@/components/AuthProvider";
import { Link } from "@/i18n/routing";
import { tasteAPI } from "@/lib/api/tasteAPI";
import { tasteErrorKey } from "@/lib/tasteError";

export default function AddToTasteButton({ postId }: { postId: string }) {
  const t = useTranslations("Taste");
  const { requireAuth } = useAuth();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const busy = useRef(false);
  const add = async () => {
    if (busy.current || !requireAuth()) return;
    busy.current = true;
    setSaving(true);
    setMessage(null);
    try { await tasteAPI.fromImages([postId]); setMessage("added"); }
    catch (error) { setMessage(tasteErrorKey(error)); }
    finally { busy.current = false; setSaving(false); }
  };
  return <div className="space-y-2">
    <Button text label={t("addImage")} loading={saving} disabled={saving || message === "added"} onClick={add} />
    {message && <p role={message === "added" ? "status" : "alert"}>{t(message)} <Link className="underline" href="/taste">{t("title")}</Link></p>}
  </div>;
}
