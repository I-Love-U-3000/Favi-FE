"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "primereact/button";
import { InputText } from "primereact/inputtext";
import { Dialog } from "primereact/dialog";
import { useAuth } from "@/components/AuthProvider";
import { Link, useRouter } from "@/i18n/routing";
import { tasteAPI, type TasteProfile, type TasteCluster } from "@/lib/api/tasteAPI";
import { tasteErrorKey } from "@/lib/tasteError";
import { searchAPI } from "@/lib/api/searchAPI";
import type { SearchPostDto } from "@/types";

export default function TastePage() {
  const t = useTranslations("Taste");
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();
  const [profile, setProfile] = useState<TasteProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [keyword, setKeyword] = useState("");
  const [images, setImages] = useState<SearchPostDto[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [tasteName, setTasteName] = useState("");
  const [target, setTarget] = useState("");
  const [nearest, setNearest] = useState<string | null>(null);
  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState(false);
  const [updated, setUpdated] = useState(false);
  const searchBusy = useRef(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [deleting, setDeleting] = useState<TasteCluster | null>(null);
  const [highlight, setHighlight] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    if (!selected.length) { setMatching(false); setMatchError(false); setTarget(""); setNearest(null); return; }
    let active = true;
    setMatching(true);
    setMatchError(false);
    tasteAPI.match(selected).then(result => {
      if (!active) return;
      setNearest(result.clusterId);
      setTarget(result.clusterId && result.similarity >= result.threshold ? result.clusterId : "");
    }).catch(() => { if (active) setMatchError(true); })
      .finally(() => { if (active) setMatching(false); });
    return () => { active = false; };
  }, [selected]);

  const search = async () => {
    if (searchBusy.current || !keyword.trim()) return;
    searchBusy.current = true;
    setSearching(true);
    setImages([]);
    setSelected([]);
    setSearchMessage(null);
    setTasteName(keyword.trim().slice(0, 40));
    try {
      const result = await searchAPI.semanticSearch({ query: keyword.trim(), pageSize: 24, k: 96 });
      setImages(result.posts);
      if (!result.posts.length) setSearchMessage("noResults");
    } catch { setSearchMessage("searchError"); }
    finally { searchBusy.current = false; setSearching(false); }
  };

  const resetSearch = () => { setKeyword(""); setImages([]); setSelected([]); setSearchMessage(null); setTasteName(""); setTarget(""); };

  const addSelected = async () => {
    if (!profile || !selected.length || selected.length > 10 || matching || matchError || (!target && (profile.clusters.length >= 5 || !tasteName.trim()))) return;
    await mutate(async () => {
      let result = await (target ? tasteAPI.addImages(target, selected) : tasteAPI.fromImages(selected));
      const cluster = target ? result.clusters.find(c => c.id === target) : result.clusters.find(c => !profile.clusters.some(old => old.id === c.id));
      if (cluster) {
        // Keep the created cluster visible even if the subsequent rename needs a retry.
        setProfile(result);
        setUpdated(true);
        window.location.hash = `cluster-${cluster.id}`;
        if (!target && cluster.label !== tasteName.trim()) {
          try { result = await tasteAPI.patchCluster(cluster.id, { label: tasteName.trim() }); }
          catch (error) {
            setEditing(cluster.id);
            setLabel(tasteName.trim());
            resetSearch();
            throw error;
          }
        }
      }
      return result;
    }, resetSearch);
  };

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) { router.replace("/login"); return; }
    let active = true;
    setLoading(true);
    setError(null);
    tasteAPI.getProfile().then(value => { if (active) setProfile(value); })
      .catch(() => { if (active) setError("loadError"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isLoading, isAuthenticated, router, attempt]);

  useEffect(() => {
    if (!profile) return;
    let timer: ReturnType<typeof setTimeout>;
    const scroll = () => {
      clearTimeout(timer);
      const id = window.location.hash.slice(1);
      const card = profile.clusters.some(cluster => `cluster-${cluster.id}` === id)
        ? document.getElementById(id) : null;
      setHighlight(card ? id : "");
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        timer = setTimeout(() => setHighlight(""), 2000);
      }
    };
    scroll();
    window.addEventListener("hashchange", scroll);
    return () => { clearTimeout(timer); window.removeEventListener("hashchange", scroll); };
  }, [profile, loading]);

  const mutate = async (action: () => Promise<TasteProfile>, done?: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      const updated = await action();
      setProfile(updated);
      setUpdated(true);
      done?.();
      // Mutation DTOs may omit representative images; refresh them in one request.
      setProfile(await tasteAPI.getProfile());
    } catch (e) { setError(tasteErrorKey(e)); }
    finally { busy.current = false; setSaving(false); }
  };

  return (
    <main className="mx-auto max-w-4xl p-6 space-y-6" style={{ color: "var(--text)" }}>
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p>{t("description")}</p>
      {(loading || isLoading) && <p role="status">{t("loading")}</p>}
      {error && <p role="alert">{t(error)}</p>}
      {updated && <p role="status">{t("updated")} <Link className="underline" href="/home">{t("viewFeed")}</Link></p>}
      <Button label={t("refresh")} text disabled={saving || loading} onClick={() => setAttempt(value => value + 1)} />
      {!loading && profile && <>
        {profile.clusters.length === 0 && <p>{t("empty")}</p>}
        <div className="space-y-5">
          {profile.clusters.map(cluster => (
            <section key={cluster.id} id={`cluster-${cluster.id}`} aria-label={cluster.label || t("unnamed")}
              className={`glass rounded-xl p-5 space-y-4 scroll-mt-6 ${highlight === `cluster-${cluster.id}` ? "ring-4 ring-violet-500" : ""}`}>
              {editing === cluster.id ? (
                <form className="flex flex-wrap gap-2" onSubmit={event => {
                  event.preventDefault();
                  void mutate(() => tasteAPI.patchCluster(cluster.id, { label }), () => setEditing(null));
                }}>
                  <InputText autoFocus aria-label={t("label")} maxLength={40} value={label} disabled={saving} onChange={e => setLabel(e.target.value)} />
                  <Button type="submit" label={t("save")} disabled={saving} />
                  <Button type="button" text label={t("cancel")} disabled={saving} onClick={() => setEditing(null)} />
                </form>
              ) : <h2 className="text-xl font-semibold break-words">{cluster.label || t("unnamed")}</h2>}
              <label className="block">{t("weight", { percent: Math.round(cluster.weight * 100) })}
                <progress className="block w-full accent-violet-500" value={cluster.weight} max={1} />
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(cluster.images ?? []).slice(0, 3).map(image => (
                  <Link key={image.postId} href={`/posts/${image.postId}`} aria-label={t("viewPost")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image.mediaUrl} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  </Link>
                ))}
              </div>
              {!cluster.images?.length && <p>{t("noImages")}</p>}
              <div className="flex flex-wrap gap-2">
                <Button label={t(cluster.locked ? "unlock" : "lock")} icon={cluster.locked ? "pi pi-lock" : "pi pi-lock-open"}
                  aria-pressed={cluster.locked} disabled={saving} onClick={() => void mutate(() => tasteAPI.patchCluster(cluster.id, { locked: !cluster.locked }))} />
                <Button text label={t("rename")} disabled={saving} onClick={() => { setEditing(cluster.id); setLabel(cluster.label); }} />
                <Button text severity="danger" label={t("delete")} disabled={saving || profile.clusters.length === 1} onClick={() => setDeleting(cluster)} />
              </div>
            </section>
          ))}
        </div>
        {profile.clusters.length === 1 && <p>{t("lastCluster")}</p>}
        <section className="glass rounded-xl p-5 space-y-4">
          <h2 className="text-xl font-semibold">{t("add")}</h2>
          {profile.clusters.length >= 5 && <p role="status">{t("full")}</p>}
          <form className="flex flex-wrap gap-3" onSubmit={event => {
            event.preventDefault();
            void search();
          }}>
            <InputText aria-label={t("keyword")} placeholder={t("keyword")} value={keyword} disabled={saving || searching} onChange={e => { setKeyword(e.target.value); setImages([]); setSelected([]); setSearchMessage(null); }} />
            <Button type="submit" label={t("searchImages")} disabled={saving || searching || !keyword.trim()} loading={searching} />
          </form>
          {searchMessage && <div><p role="status">{t(searchMessage)}</p>
            <Button text label={t("quickText")} disabled={saving || searching || !keyword.trim() || profile.clusters.length >= 5}
              onClick={() => void mutate(() => tasteAPI.fromKeyword(keyword.trim()), resetSearch)} />
          </div>}
          {!!images.length && <div className="space-y-4">
            <p>{t("selectionHint")}</p>
            <p role="status">{t("selectionCount", { count: selected.length })}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3" aria-label={t("searchGrid")}>
              {images.map((image, index) => {
                const checked = selected.includes(image.id);
                return <button key={image.id} type="button" aria-pressed={checked} aria-label={t("imageChoice", { number: index + 1 })}
                  disabled={saving || (!checked && selected.length >= 10)}
                  onClick={() => { setMatching(true); setSelected(current => checked ? current.filter(id => id !== image.id) : [...current, image.id]); }}
                  className={`relative aspect-square overflow-hidden rounded-xl border-4 focus-visible:outline-2 disabled:opacity-60 ${checked ? "border-violet-500" : "border-transparent"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                  {checked && <span aria-hidden="true" className="absolute top-1 right-1 rounded-full bg-violet-600 text-white px-2">✓</span>}
                </button>;
              })}
            </div>
            <InputText aria-label={t("label")} maxLength={40} value={tasteName} disabled={saving} onChange={e => setTasteName(e.target.value)} />
            {matching && <p role="status">{t("matching")}</p>}
            {matchError && <p role="alert">{t("matchError")}</p>}
            <fieldset className="space-y-2" disabled={saving || matching || !selected.length || matchError}>
              <legend>{t("destination")}</legend>
              <label className="block"><input type="radio" name="keyword-taste-target" checked={!target} disabled={profile.clusters.length >= 5} onChange={() => setTarget("")} /> {t("newTaste")}</label>
              {profile.clusters.map(cluster => <label key={cluster.id} className="block" title={cluster.locked ? t("locked") : undefined}>
                <input type="radio" name="keyword-taste-target" checked={target === cluster.id} disabled={cluster.locked} onChange={() => setTarget(cluster.id)} /> {cluster.label || t("unnamed")} {cluster.locked && <i className="pi pi-lock" aria-hidden="true" />} {nearest === cluster.id && <span>{t("nearest")}</span>}
              </label>)}
            </fieldset>
            <Button label={t("confirm")} loading={saving} disabled={saving || matching || matchError || !selected.length || (!target && (profile.clusters.length >= 5 || !tasteName.trim()))}
              onClick={() => void addSelected()} />
          </div>}
          <p>{t("imageHint")}</p>
        </section>
      </>}
      <Dialog visible={!!deleting} header={t("delete")} onHide={() => { if (!saving) setDeleting(null); }} modal
        closable={!saving} style={{ width: "28rem", maxWidth: "95vw" }}>
        <p>{t("confirmDelete", { label: deleting?.label || t("unnamed") })}</p>
        <div className="grid grid-cols-3 gap-2 mt-3">
          {(deleting?.images ?? []).slice(0, 3).map(image => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={image.postId} src={image.mediaUrl} alt="" className="aspect-square w-full rounded-lg object-cover" />
          ))}
        </div>
        <div className="flex gap-2 mt-4">
          <Button severity="danger" label={t("delete")} disabled={saving} loading={saving}
            onClick={() => { if (deleting) void mutate(() => tasteAPI.deleteCluster(deleting.id), () => setDeleting(null)); }} />
          <Button text label={t("cancel")} disabled={saving} onClick={() => setDeleting(null)} />
        </div>
      </Dialog>
    </main>
  );
}
