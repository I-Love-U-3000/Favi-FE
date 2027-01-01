"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import { Dialog } from "primereact/dialog";
import { Button } from "primereact/button";
import { InputText } from "primereact/inputtext";
import { InputTextarea } from "primereact/inputtextarea";
import { useTranslations } from "next-intl";

import collectionAPI from "@/lib/api/collectionAPI";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import { PrivacyLevel, CollectionResponse } from "@/types";

/* ==================== Image compression helpers ==================== */
const MAX_TARGET_BYTES = 50 * 1024 * 1024; // 50MB
const MAX_DIMENSION = 4000;

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function compressIfNeeded(file: File): Promise<File> {
  if (file.size <= MAX_TARGET_BYTES) return file;

  try {
    const img = await loadImage(file);
    const scaleBySize = Math.sqrt(MAX_TARGET_BYTES / file.size);
    const scaleByDim = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const scale = Math.min(scaleBySize, scaleByDim, 1);

    if (!isFinite(scale) || scale >= 1) return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise<File>((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(
            new File([blob], file.name.replace(/\.[^/.]+$/, "_scaled.jpg"), {
              type: blob.type || "image/jpeg",
            })
          );
        },
        "image/jpeg",
        0.92
      );
    });
  } catch (e) {
    console.error("Image compression failed:", e);
    return file;
  }
}

interface CollectionDialogProps {
  visible: boolean;
  onHide: () => void;
  collection?: CollectionResponse | null;
  onSuccess?: () => void;
}

export default function CollectionDialog({
  visible,
  onHide,
  collection,
  onSuccess,
}: CollectionDialogProps) {
  const { user } = useAuth();
  const { showToast } = useOverlay();
  const t = useTranslations("CollectionDialog");
  const isEditMode = !!collection;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevel>(PrivacyLevel.Public);
  const [coverImageUrl, setCoverImageUrl] = useState<string>("");
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewObjectUrlRef = useRef<string | null>(null);

  const privacyOptions = useMemo(
    () => [
      { value: PrivacyLevel.Public, icon: "pi pi-globe", label: t("Public"), description: t("PublicDescription") },
      { value: PrivacyLevel.Followers, icon: "pi pi-users", label: t("Followers"), description: t("FollowersDescription") },
      { value: PrivacyLevel.Private, icon: "pi pi-lock", label: t("Private"), description: t("PrivateDescription") },
    ],
    [t]
  );

  const revokePreviewUrl = () => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (visible) {
      revokePreviewUrl();
      setFormError(null);
      setIsDragging(false);
      if (collection) {
        setTitle(collection.title || "");
        setDescription(collection.description || "");
        setPrivacyLevel(collection.privacyLevel ?? PrivacyLevel.Public);
        setCoverImageUrl(collection.coverImageUrl || "");
        setCoverImageFile(null);
      } else {
        setTitle("");
        setDescription("");
        setPrivacyLevel(PrivacyLevel.Public);
        setCoverImageUrl("");
        setCoverImageFile(null);
      }
    }
    return () => {
      if (!visible) revokePreviewUrl();
    };
  }, [visible, collection]);

  const reset = () => {
    revokePreviewUrl();
    setTitle("");
    setDescription("");
    setPrivacyLevel(PrivacyLevel.Public);
    setCoverImageUrl("");
    setCoverImageFile(null);
    setIsDragging(false);
    setLoading(false);
    setFormError(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleHide = () => {
    reset();
    onHide();
  };

  const save = async () => {
    if (!title.trim()) {
      setFormError(t("ValidationTitleRequired"));
      return;
    }

    if (!user?.id) {
      setFormError(t("ValidationAuthRequired"));
      showToast({
        severity: "warn",
        summary: t("ErrorTitle"),
        detail: t("ValidationAuthRequired"),
      });
      return;
    }

    try {
      setLoading(true);
      setFormError(null);

      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        privacyLevel,
        coverImage: coverImageFile,
      };

      if (isEditMode && collection) {
        await collectionAPI.update(collection.id, payload);
        showToast({
          severity: "success",
          summary: t("SuccessTitle"),
          detail: t("UpdateSuccess"),
        });
      } else {
        await collectionAPI.create(payload);
        showToast({
          severity: "success",
          summary: t("SuccessTitle"),
          detail: t("CreateSuccess"),
        });
      }

      reset();
      onSuccess?.();
      onHide();
    } catch (error: any) {
      const message = error?.error || error?.message || t("SaveError");
      setFormError(message);
      showToast({
        severity: "error",
        summary: t("ErrorTitle"),
        detail: message,
      });
    } finally {
      setLoading(false);
    }
  };

  const pickFile = () => fileRef.current?.click();

  const processCoverFile = async (f: File) => {
    if (!f.type.startsWith("image/")) {
      setFormError(t("ValidationImageOnly"));
      return;
    }

    try {
      setFormError(null);
      const processedFile = await compressIfNeeded(f);
      revokePreviewUrl();
      const url = URL.createObjectURL(processedFile);
      previewObjectUrlRef.current = url;
      setCoverImageFile(processedFile);
      setCoverImageUrl(url);
    } catch {
      setFormError(t("ProcessError"));
    }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    await processCoverFile(f);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    await processCoverFile(f);
  };

  const removeCoverImage = () => {
    revokePreviewUrl();
    setCoverImageFile(null);
    setCoverImageUrl(isEditMode && collection?.coverImageUrl ? collection.coverImageUrl : "");
    if (fileRef.current) fileRef.current.value = "";
  };

  const headerNode = (
    <div className="flex items-center gap-2.5">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
        style={{ backgroundColor: "var(--primary)" }}
      >
        <i className={`pi ${isEditMode ? "pi-pencil" : "pi-folder-plus"} text-sm`} />
      </div>
      <div>
        <h3 className="text-base font-semibold" style={{ color: "var(--text)" }}>
          {isEditMode ? t("EditTitle") : t("CreateTitle")}
        </h3>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {isEditMode ? t("EditSubtitle") : t("CreateSubtitle")}
        </p>
      </div>
    </div>
  );

  return (
    <Dialog
      header={headerNode}
      visible={visible}
      onHide={handleHide}
      modal
      style={{ width: 600, maxWidth: "95vw" }}
      className="rounded-2xl overflow-hidden shadow-2xl"
      footer={
        <div className="flex justify-end gap-2">
          <Button label={t("Cancel")} className="p-button-text" onClick={handleHide} disabled={loading} />
          <Button
            label={loading ? t("Saving") : isEditMode ? t("Update") : t("Create")}
            icon={loading ? "pi pi-spin pi-spinner" : isEditMode ? "pi pi-check" : "pi pi-plus"}
            onClick={save}
            disabled={loading || !title.trim()}
          />
        </div>
      }
    >
      <div className="space-y-4">
        {/* Inline error banner */}
        {formError && (
          <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm flex items-center gap-2">
            <i className="pi pi-exclamation-circle shrink-0" />
            <span className="flex-1">{formError}</span>
            <button type="button" onClick={() => setFormError(null)} className="opacity-70 hover:opacity-100">
              <i className="pi pi-times text-xs" />
            </button>
          </div>
        )}

        {/* Cover Image */}
        <div>
          <label className="block text-sm font-semibold mb-1.5" style={{ color: "var(--text)" }}>
            {t("CoverImage")}
          </label>
          <div
            role="button"
            tabIndex={0}
            onClick={pickFile}
            onKeyDown={(e) => e.key === "Enter" && pickFile()}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className="relative w-full h-36 rounded-xl border-2 border-dashed overflow-hidden flex items-center justify-center cursor-pointer transition-colors"
            style={{
              borderColor: isDragging ? "var(--primary)" : "var(--border)",
              backgroundColor: isDragging ? "var(--primary-subtle)" : "var(--bg)",
            }}
          >
            {coverImageUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={coverImageUrl} alt={t("CoverImage")} className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 transition-opacity flex items-center justify-center">
                  <span className="px-3 py-1.5 rounded-full bg-black/70 text-white text-xs font-medium flex items-center gap-1.5">
                    <i className="pi pi-image text-xs" />
                    {t("ChooseFile")}
                  </span>
                </div>
              </>
            ) : (
              <div className="text-center space-y-1.5 px-4" style={{ color: "var(--text-secondary)" }}>
                <i className="pi pi-image text-2xl opacity-70" />
                <div className="text-sm">{t("NoCoverImage")}</div>
              </div>
            )}
            {coverImageFile && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeCoverImage();
                }}
                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-red-600/90 text-white hover:bg-red-600 grid place-items-center shadow-md transition-transform hover:scale-110"
                title={t("RemoveCoverImage")}
                aria-label={t("RemoveCoverImage")}
              >
                <i className="pi pi-times text-xs" />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Button label={t("ChooseFile")} icon="pi pi-image" size="small" outlined onClick={pickFile} type="button" />
            {coverImageFile && (
              <span className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                {coverImageFile.name}
              </span>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
        </div>

        {/* Title */}
        <div>
          <label className="block text-sm font-semibold mb-1.5" style={{ color: "var(--text)" }}>
            {t("CollectionName")} <span className="text-red-500">*</span>
          </label>
          <InputText
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full"
            placeholder={t("CollectionNamePlaceholder")}
            maxLength={100}
          />
          <div className="text-xs mt-1 text-right" style={{ color: "var(--text-secondary)" }}>
            {title.length}/100
          </div>
        </div>

        {/* Description */}
        <div>
          <label className="block text-sm font-semibold mb-1.5" style={{ color: "var(--text)" }}>
            {t("Description")}
          </label>
          <InputTextarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className="w-full"
            placeholder={t("DescriptionPlaceholder")}
            maxLength={500}
          />
          <div className="text-xs mt-1 text-right" style={{ color: "var(--text-secondary)" }}>
            {description.length}/500
          </div>
        </div>

        {/* Privacy Level */}
        <div>
          <label className="block text-sm font-semibold mb-2" style={{ color: "var(--text)" }}>
            {t("Privacy")}
          </label>
          <div className="grid grid-cols-1 gap-2">
            {privacyOptions.map((opt) => {
              const active = privacyLevel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPrivacyLevel(opt.value)}
                  className="flex items-center gap-3 border rounded-xl p-3 text-left transition-colors"
                  style={{
                    borderColor: active ? "var(--primary)" : "var(--border)",
                    backgroundColor: active ? "var(--primary-subtle)" : "transparent",
                  }}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: active ? "var(--primary)" : "var(--bg-hover)",
                      color: active ? "#fff" : "var(--text-secondary)",
                    }}
                  >
                    <i className={`${opt.icon} text-sm`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                      {opt.label}
                    </div>
                    <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      {opt.description}
                    </div>
                  </div>
                  {active && <i className="pi pi-check text-sm" style={{ color: "var(--primary)" }} />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
