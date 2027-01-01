"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Dialog } from "primereact/dialog";
import { Button } from "primereact/button";
import Cropper, { Area } from "react-easy-crop";
import { useTranslations } from "next-intl";

import storyAPI from "@/lib/api/storyAPI";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import { PrivacyLevel } from "@/types";

interface StoryDialogProps {
  visible: boolean;
  onHide: () => void;
  onSuccess?: () => void;
}

// Story aspect ratio (9:16 for stories - typical mobile story format)
const STORY_ASPECT = 9 / 16;

const MAX_TARGET_BYTES = 50 * 1024 * 1024; // 50MB
const MAX_DIMENSION = 4000;

/** ------------ Image helpers ------------ */
function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.crossOrigin = "anonymous";
    img.src = url;
  });
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await createImage(url);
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
  } catch {
    return file;
  }
}

async function getCroppedFile(
  imageSrc: string,
  cropPixels: Area,
  originalName: string,
  quality = 0.92
): Promise<File | null> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cropPixels.width));
  canvas.height = Math.max(1, Math.round(cropPixels.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(
    image,
    cropPixels.x,
    cropPixels.y,
    cropPixels.width,
    cropPixels.height,
    0,
    0,
    canvas.width,
    canvas.height
  );

  const baseName = originalName.replace(/\.[^/.]+$/, "");
  return new Promise<File | null>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return resolve(null);
        resolve(new File([blob], `${baseName}_story.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      quality
    );
  });
}

type Step = 1 | 2;

export default function StoryDialog({
  visible,
  onHide,
  onSuccess,
}: StoryDialogProps) {
  const { requireAuth } = useAuth();
  const { showToast } = useOverlay();
  const t = useTranslations("StoryDialog");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>(1);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);

  // Crop states
  const [crop, setCrop] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cropPixels, setCropPixels] = useState<Area | null>(null);

  // Privacy
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevel>(PrivacyLevel.Public);

  // UI states
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const privacyOptions = useMemo(
    () => [
      { value: PrivacyLevel.Public, icon: "pi pi-globe", label: t("Public"), description: t("PublicDescription") },
      { value: PrivacyLevel.Followers, icon: "pi pi-users", label: t("Followers"), description: t("FollowersDescription") },
      { value: PrivacyLevel.Private, icon: "pi pi-lock", label: t("Private"), description: t("PrivateDescription") },
    ],
    [t]
  );

  // Build preview URL when file changes
  useEffect(() => {
    if (mediaFile) {
      const url = URL.createObjectURL(mediaFile);
      setMediaPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setMediaPreviewUrl("");
  }, [mediaFile]);

  const resetAll = useCallback(() => {
    setStep(1);
    setMediaFile(null);
    setMediaPreviewUrl("");
    setIsDragging(false);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCropPixels(null);
    setPrivacyLevel(PrivacyLevel.Public);
    setUploading(false);
    setFormError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleClose = () => {
    resetAll();
    onHide();
  };

  const triggerFilePicker = () => fileInputRef.current?.click();

  const handleSelectedFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setFormError(t("ValidationImageOnly"));
      return;
    }

    if (file.size > MAX_TARGET_BYTES) {
      try {
        const processed = await compressIfNeeded(file);
        if (processed.size > MAX_TARGET_BYTES) {
          setFormError(t("ValidationSize"));
          return;
        }
        setFormError(null);
        setMediaFile(processed);
        setStep(2);
      } catch {
        setFormError(t("ProcessError"));
      }
      return;
    }

    setFormError(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCropPixels(null);
    setMediaFile(file);
    setStep(2);
  };

  const onFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await handleSelectedFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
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
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await handleSelectedFile(file);
  };

  const onCropComplete = useCallback((_area: Area, areaPixels: Area) => {
    setCropPixels(areaPixels);
  }, []);

  const shareStorySafe = async () => {
    if (!requireAuth()) {
      showToast({
        severity: "warn",
        summary: t("ErrorTitle"),
        detail: t("AuthRequired"),
      });
      return;
    }
    if (!mediaFile || uploading) return;

    try {
      setUploading(true);
      setFormError(null);

      // Export cropped image if crop coordinates are available so uploaded story matches preview
      let fileToUpload = mediaFile;
      if (mediaPreviewUrl && cropPixels) {
        const cropped = await getCroppedFile(mediaPreviewUrl, cropPixels, mediaFile.name);
        if (cropped) fileToUpload = cropped;
      }

      await storyAPI.create(fileToUpload, privacyLevel);

      showToast({
        severity: "success",
        summary: t("SuccessTitle"),
        detail: t("Success"),
      });
      onSuccess?.();
      handleClose();
    } catch (e: any) {
      const message = e?.error || e?.message || t("Error");
      setFormError(message);
      showToast({
        severity: "error",
        summary: t("ErrorTitle"),
        detail: message,
      });
    } finally {
      setUploading(false);
    }
  };

  const headerNode = (
    <div className="flex items-center justify-between w-full gap-3 pr-2">
      <div className="flex items-center gap-2.5 min-w-0">
        {step === 2 ? (
          <button
            type="button"
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: "var(--text)" }}
            onClick={() => setStep(1)}
            aria-label={t("Back")}
            disabled={uploading}
          >
            <i className="pi pi-arrow-left text-sm" />
          </button>
        ) : (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: "var(--primary)" }}
          >
            <i className="pi pi-bolt text-sm" />
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-base font-semibold truncate" style={{ color: "var(--text)" }}>
            {step === 1 ? t("Title") : t("CropTitle")}
          </h3>
          <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
            {step === 1 ? t("Subtitle") : t("CropSubtitle")}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {step === 2 && (
          <Button
            label={uploading ? t("Sharing") : t("Share")}
            icon={uploading ? "pi pi-spin pi-spinner" : "pi pi-send"}
            size="small"
            onClick={shareStorySafe}
            disabled={uploading || !mediaFile}
          />
        )}
      </div>
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={handleClose}
      header={headerNode}
      modal
      style={{ width: "95vw", maxWidth: "740px", height: "85vh", maxHeight: "700px" }}
      className="rounded-2xl overflow-hidden shadow-2xl"
      contentClassName="!p-0 flex flex-col overflow-hidden"
    >
      {/* Progress bar */}
      {uploading && (
        <div className="w-full h-1 relative overflow-hidden shrink-0" style={{ backgroundColor: "var(--border)" }}>
          <div className="absolute top-0 left-0 h-full animate-pulse w-full" style={{ backgroundColor: "var(--primary)" }} />
        </div>
      )}

      {/* Inline error banner */}
      {formError && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm flex items-center gap-2 shrink-0">
          <i className="pi pi-exclamation-circle shrink-0" />
          <span className="flex-1">{formError}</span>
          <button type="button" onClick={() => setFormError(null)} className="opacity-70 hover:opacity-100">
            <i className="pi pi-times text-xs" />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,image/*"
        onChange={onFileSelect}
        className="hidden"
      />

      {/* STEP 1: Pick media */}
      {step === 1 && (
        <div className="flex-1 min-h-0 flex items-center justify-center p-6 overflow-y-auto">
          {!mediaFile ? (
            <div
              role="button"
              tabIndex={0}
              onClick={triggerFilePicker}
              onKeyDown={(e) => e.key === "Enter" && triggerFilePicker()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className="w-full max-w-md border-2 border-dashed rounded-2xl h-[380px] flex items-center justify-center cursor-pointer transition-colors"
              style={{
                borderColor: isDragging ? "var(--primary)" : "var(--border)",
                backgroundColor: isDragging ? "var(--primary-subtle)" : "var(--bg)",
              }}
            >
              <div className="text-center space-y-3 px-6" style={{ color: "var(--text-secondary)" }}>
                <div
                  className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center"
                  style={{ backgroundColor: "var(--primary-subtle)", color: "var(--primary)" }}
                >
                  <i className="pi pi-bolt text-3xl" />
                </div>
                <div className="text-lg font-semibold" style={{ color: "var(--text)" }}>
                  {t("DragDrop")}
                </div>
                <div className="text-sm">{t("OrSelect")}</div>
                <div className="text-xs opacity-75">{t("SupportedFormats")}</div>
                <div className="pt-2">
                  <Button
                    label={t("ChoosePhoto")}
                    icon="pi pi-plus"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerFilePicker();
                    }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-sm space-y-4">
              <div
                className="relative rounded-2xl overflow-hidden border bg-black flex items-center justify-center"
                style={{ borderColor: "var(--border)", aspectRatio: STORY_ASPECT, maxHeight: "420px", margin: "0 auto" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaPreviewUrl} alt="Preview" className="w-full h-full object-contain" />
              </div>

              <div className="flex gap-2 justify-center">
                <Button label={t("ChangePhoto")} icon="pi pi-refresh" outlined size="small" onClick={triggerFilePicker} />
                <Button label={t("Continue")} icon="pi pi-arrow-right" iconPos="right" size="small" onClick={() => setStep(2)} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: Crop & privacy */}
      {step === 2 && (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_300px] overflow-hidden">
          {/* Left: 9:16 crop area */}
          <div className="relative bg-black flex items-center justify-center p-4 overflow-hidden min-h-[300px]">
            <div
              className="relative w-full max-w-[300px]"
              style={{
                aspectRatio: STORY_ASPECT,
                maxHeight: "100%",
              }}
            >
              {mediaPreviewUrl && (
                <Cropper
                  image={mediaPreviewUrl}
                  crop={crop}
                  zoom={zoom}
                  aspect={STORY_ASPECT}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={onCropComplete}
                  showGrid={false}
                  objectFit="contain"
                />
              )}
            </div>
          </div>

          {/* Right: controls */}
          <div
            className="border-t md:border-t-0 md:border-l p-4 space-y-5 overflow-y-auto"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-secondary)" }}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                  {t("Zoom")}
                </span>
                <span className="text-xs font-mono" style={{ color: "var(--text-secondary)" }}>
                  {zoom.toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-[var(--primary)]"
              />
            </div>

            <div>
              <div className="text-sm font-semibold mb-2" style={{ color: "var(--text)" }}>
                {t("Privacy")}
              </div>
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

            {mediaFile && (
              <div className="text-xs px-3 py-2 rounded-lg border" style={{ borderColor: "var(--border)", color: "var(--text-secondary)" }}>
                <div className="truncate font-medium" style={{ color: "var(--text)" }}>
                  {mediaFile.name}
                </div>
                <div className="mt-0.5">{(mediaFile.size / (1024 * 1024)).toFixed(2)} MB</div>
              </div>
            )}

            <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
              <Button
                label={t("ChangePhoto")}
                icon="pi pi-refresh"
                outlined
                className="w-full"
                onClick={triggerFilePicker}
                disabled={uploading}
              />
              <Button
                label={t("RemovePhoto")}
                icon="pi pi-trash"
                className="p-button-text p-button-danger w-full"
                onClick={() => {
                  setMediaFile(null);
                  setMediaPreviewUrl("");
                  setCropPixels(null);
                  setStep(1);
                }}
                disabled={uploading}
              />
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
