"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "primereact/button";
import { useAuth } from "@/components/AuthProvider";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useRouter } from "@/i18n/routing";
import { tasteAPI, type OnboardingImage } from "@/lib/api/tasteAPI";

export default function TasteOnboardingPage() {
  const t = useTranslations("TasteOnboarding");
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [images, setImages] = useState<OnboardingImage[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<"loadError" | "submitError" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const submitting = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    tasteAPI.getOnboardingGrid().then((grid) => {
      if (grid.length !== 24 || new Set(grid.map((image) => image.postId)).size !== 24) {
        throw new Error("Invalid onboarding grid");
      }
      if (active) setImages(grid);
    }).catch(() => {
      if (active) setError("loadError");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [isAuthenticated, isLoading, router, attempt]);

  const toggle = (id: string) => {
    setSelected((current) => current.includes(id)
      ? current.filter((value) => value !== id)
      : current.length < 10 ? [...current, id] : current);
  };

  const submit = async () => {
    if (submitting.current || selected.length < 6 || selected.length > 10) return;
    submitting.current = true;
    setSaving(true);
    setError(null);
    try {
      await tasteAPI.submitOnboarding(selected);
      router.replace("/home");
    } catch {
      setError("submitError");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl p-6 space-y-6" style={{ color: "var(--text)" }}>
      <div className="flex justify-end"><LanguageSwitcher /></div>
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p>{t("description")}</p>
      <p role="status" aria-live="polite">{t("count", { count: selected.length })}</p>
      {(loading || isLoading) && <p role="status">{t("loading")}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {error === "loadError" && <Button label={t("retry")} onClick={() => setAttempt((value) => value + 1)} />}
      {!loading && !isLoading && error !== "loadError" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3" aria-label={t("gridLabel")}>
          {images.map((image, index) => {
            const checked = selected.includes(image.postId);
            return (
              <button key={image.postId} type="button" aria-pressed={checked}
                aria-label={t("imageLabel", { number: index + 1 })}
                disabled={saving || (!checked && selected.length >= 10)}
                onClick={() => toggle(image.postId)}
                className={`relative aspect-square overflow-hidden rounded-xl border-4 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 ${checked ? "border-violet-500" : "border-transparent"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.mediaUrl} alt="" className="h-full w-full object-cover" />
                {checked && <span aria-hidden="true" className="absolute top-1 right-1 rounded-full bg-violet-600 text-white px-2">✓</span>}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex gap-3">
        <Button label={t("continue")} loading={saving} onClick={submit}
          disabled={isLoading || loading || error === "loadError" || saving || selected.length < 6 || selected.length > 10} />
        <Button label={t("skip")} text disabled={saving} onClick={() => router.replace("/home")} />
      </div>
    </main>
  );
}
