'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Cropper, { Area } from 'react-easy-crop';
import { useTranslations } from 'next-intl';

import postAPI from '@/lib/api/postAPI';
import { useAuth } from '@/components/AuthProvider';
import { useOverlay } from '@/components/RootProvider';
import { PrivacyLevel, PostResponse } from '@/types';

import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Chips } from 'primereact/chips';
import { Galleria } from 'primereact/galleria';
import LocationIQAutoComplete from './LocationIQAutoComplete';

interface SelectedPlace {
  placeName: string;
  coordinates: [number, number]; // [lng, lat]
  fullAddress: string;
}

interface InstagramPostDialogProps {
  visible: boolean;
  onHide: () => void;
  onSuccess?: (post: PostResponse) => void;
}

type Step = 1 | 2 | 3;
type AspectKey = 'square' | 'portrait' | 'landscape';

const ASPECTS: Record<AspectKey, number> = {
  square: 1 / 1,
  portrait: 4 / 5,
  landscape: 16 / 9,
};

const MAX_TARGET_BYTES = 50 * 1024 * 1024;
const MAX_DIMENSION = 4000;

/** ------------ Image helpers (preview + crop export + compress) ------------ */
function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.crossOrigin = 'anonymous';
    img.src = url;
  });
}

async function getCroppedCanvas(imageSrc: string, cropPixels: Area): Promise<HTMLCanvasElement | null> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cropPixels.width));
  canvas.height = Math.max(1, Math.round(cropPixels.height));
  const ctx = canvas.getContext('2d');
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
  return canvas;
}

async function getCroppedPreviewDataUrl(imageSrc: string, cropPixels: Area, quality = 0.92): Promise<string> {
  const canvas = await getCroppedCanvas(imageSrc, cropPixels);
  if (!canvas) return imageSrc;
  return canvas.toDataURL('image/jpeg', quality);
}

async function getCroppedFile(imageSrc: string, cropPixels: Area, originalName: string, quality = 0.92): Promise<File | null> {
  const canvas = await getCroppedCanvas(imageSrc, cropPixels);
  if (!canvas) return null;
  const baseName = originalName.replace(/\.[^/.]+$/, '');
  return new Promise<File | null>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return resolve(null);
        resolve(new File([blob], `${baseName}_cropped.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      quality
    );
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

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise<File>((resolve) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) return resolve(file);
          resolve(
            new File([blob], file.name.replace(/\.[^/.]+$/, '_scaled.jpg'), {
              type: blob.type || 'image/jpeg',
            })
          );
        },
        'image/jpeg',
        0.9
      );
    });
  } catch {
    return file;
  }
}

async function processFiles(files: FileList | File[]): Promise<File[]> {
  const arr = Array.from(files).filter((f) => f.type.startsWith('image/'));
  const processed: File[] = [];
  for (const f of arr) processed.push(await compressIfNeeded(f));
  return processed;
}

/** ------------ Component ------------ */
const InstagramPostDialog: React.FC<InstagramPostDialogProps> = ({ visible, onHide, onSuccess }) => {
  const { requireAuth } = useAuth();
  const { showToast } = useOverlay();
  const t = useTranslations('PostDialog');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>(1);
  const [media, setMedia] = useState<File[]>([]);
  const [mediaPreviewUrls, setMediaPreviewUrls] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Crop states
  const [activeIndex, setActiveIndex] = useState(0);
  const [aspectKey, setAspectKey] = useState<AspectKey>('square');
  const [crop, setCrop] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  // per-image cropPixels + croppedPreviewDataUrl
  const [cropPixelsByIndex, setCropPixelsByIndex] = useState<Record<number, Area>>({});
  const [croppedPreviewByIndex, setCroppedPreviewByIndex] = useState<Record<number, string>>({});

  // Post meta
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [privacyLevel, setPrivacyLevel] = useState<PrivacyLevel>(PrivacyLevel.Public);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlace | null>(null);

  // UI states
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lightboxActive, setLightboxActive] = useState(false);
  const [lightboxActiveIndex, setLightboxActiveIndex] = useState(0);

  const privacyOptions = useMemo(
    () => [
      { value: PrivacyLevel.Public, icon: 'pi pi-globe', label: t('Public'), description: t('PublicDescription') },
      { value: PrivacyLevel.Followers, icon: 'pi pi-users', label: t('Followers'), description: t('FollowersDescription') },
      { value: PrivacyLevel.Private, icon: 'pi pi-lock', label: t('Private'), description: t('PrivateDescription') },
    ],
    [t]
  );

  // Build object URLs
  useEffect(() => {
    const urls = media.map((file) => URL.createObjectURL(file));
    setMediaPreviewUrls(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [media]);

  const resetAll = useCallback(() => {
    setStep(1);
    setMedia([]);
    setMediaPreviewUrls([]);
    setActiveIndex(0);
    setIsDragging(false);

    setAspectKey('square');
    setCrop({ x: 0, y: 0 });
    setZoom(1);

    setCropPixelsByIndex({});
    setCroppedPreviewByIndex({});

    setCaption('');
    setTags([]);
    setPrivacyLevel(PrivacyLevel.Public);
    setSelectedPlace(null);

    setFormError(null);
    setUploading(false);
    setLightboxActive(false);
    setLightboxActiveIndex(0);

    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const handleClose = () => {
    resetAll();
    onHide();
  };

  const triggerFilePicker = () => fileInputRef.current?.click();

  const addSelectedFiles = async (files: FileList | File[]) => {
    const raw = Array.from(files);
    const hasInvalid = raw.some((f) => !f.type.startsWith('image/'));
    if (hasInvalid) {
      setFormError(t('ValidationImageOnly'));
    } else {
      setFormError(null);
    }

    const newFiles = await processFiles(raw);
    if (newFiles.length === 0) return;

    setMedia((prev) => [...prev, ...newFiles]);
    setStep(2);
  };

  const onFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    await addSelectedFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = '';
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
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;
    await addSelectedFiles(files);
  };

  const removeMediaAt = (idx: number) => {
    const remaining = media.length - 1;
    setMedia((prev) => prev.filter((_, i) => i !== idx));

    // Re-index crop maps so remaining images keep their crops
    setCropPixelsByIndex((prev) => {
      const next: Record<number, Area> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < idx) next[ki] = v;
        else if (ki > idx) next[ki - 1] = v;
      });
      return next;
    });
    setCroppedPreviewByIndex((prev) => {
      const next: Record<number, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < idx) next[ki] = v;
        else if (ki > idx) next[ki - 1] = v;
      });
      return next;
    });

    if (remaining <= 0) {
      setActiveIndex(0);
      setStep(1);
    } else {
      setActiveIndex((cur) => Math.min(cur, remaining - 1));
    }
  };

  const onCropComplete = useCallback(
    (_area: Area, areaPixels: Area) => {
      setCropPixelsByIndex((prev) => ({ ...prev, [activeIndex]: areaPixels }));
    },
    [activeIndex]
  );

  const applyCropForCurrent = useCallback(async () => {
    const src = mediaPreviewUrls[activeIndex];
    const pixels = cropPixelsByIndex[activeIndex];
    if (!src || !pixels) return;

    const dataUrl = await getCroppedPreviewDataUrl(src, pixels);
    setCroppedPreviewByIndex((prev) => ({ ...prev, [activeIndex]: dataUrl }));
  }, [activeIndex, cropPixelsByIndex, mediaPreviewUrls]);

  const openLightboxOriginal = (idx: number) => {
    setLightboxActiveIndex(idx);
    setLightboxActive(true);
  };

  const displayUrls = useMemo(() => {
    return media.map((_, idx) => croppedPreviewByIndex[idx] || mediaPreviewUrls[idx] || '');
  }, [media, mediaPreviewUrls, croppedPreviewByIndex]);

  const goNextFromCrop = async () => {
    await applyCropForCurrent();
    setStep(3);
  };

  const sharePostSafe = async () => {
    if (!requireAuth()) {
      showToast({
        severity: 'warn',
        summary: t('ErrorTitle'),
        detail: t('AuthRequired'),
      });
      return;
    }
    if (uploading) return;

    const cleanedTags = (tags || []).map((tItem) => tItem.trim()).filter(Boolean);
    const trimmedCaption = caption.trim();

    if (!trimmedCaption && cleanedTags.length === 0) {
      setFormError(t('ValidationEmpty'));
      return;
    }

    setFormError(null);

    const location =
      selectedPlace && selectedPlace.coordinates
        ? {
            name: selectedPlace.placeName,
            fullAddress: selectedPlace.fullAddress,
            latitude: selectedPlace.coordinates[1],
            longitude: selectedPlace.coordinates[0],
          }
        : undefined;

    let created: PostResponse | null = null;

    try {
      setUploading(true);

      const form = new FormData();
      form.append('Caption', trimmedCaption);
      cleanedTags.forEach((tag) => form.append('Tags', tag));
      form.append('PrivacyLevel', String(privacyLevel));

      if (location) {
        form.append('Location.Name', location.name);
        if (location.fullAddress) form.append('Location.FullAddress', location.fullAddress);
        if (location.latitude != null) form.append('Location.Latitude', String(location.latitude));
        if (location.longitude != null) form.append('Location.Longitude', String(location.longitude));
      }

      // Upload cropped version when the user adjusted the crop, otherwise original
      for (let i = 0; i < media.length; i++) {
        const originalFile = media[i];
        const pixels = cropPixelsByIndex[i];
        const src = mediaPreviewUrls[i];
        if (pixels && src) {
          const cropped = await getCroppedFile(src, pixels, originalFile.name);
          form.append('mediaFiles', cropped || originalFile);
        } else {
          form.append('mediaFiles', originalFile);
        }
      }

      created = await postAPI.create(form);

      showToast({
        severity: 'success',
        summary: t('SuccessTitle'),
        detail: t('Success'),
      });
      onSuccess?.(created);
      handleClose();
    } catch (e: any) {
      if (created?.id) {
        try {
          await postAPI.delete(created.id);
        } catch {}
      }
      const message = e?.error || e?.message || t('Error');
      setFormError(message);
      showToast({
        severity: 'error',
        summary: t('ErrorTitle'),
        detail: message,
      });
    } finally {
      setUploading(false);
    }
  };

  const stepTitle = step === 1 ? t('Title') : step === 2 ? t('StepCrop') : t('StepDetails');
  const stepSubtitle = t('Subtitle');

  const headerNode = (
    <div className="flex items-center justify-between w-full gap-3 pr-2">
      <div className="flex items-center gap-2.5 min-w-0">
        {step > 1 ? (
          <button
            type="button"
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--text)' }}
            onClick={() => setStep(step === 2 ? 1 : 2)}
            aria-label={t('Back')}
            disabled={uploading}
          >
            <i className="pi pi-arrow-left text-sm" />
          </button>
        ) : (
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: 'var(--primary)' }}
          >
            <i className="pi pi-image text-sm" />
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-base font-semibold truncate" style={{ color: 'var(--text)' }}>
            {stepTitle}
          </h3>
          <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
            {stepSubtitle}
          </p>
        </div>
      </div>

      {/* Step indicators */}
      <div className="hidden sm:flex items-center gap-1.5 text-xs">
        {([1, 2, 3] as Step[]).map((s) => (
          <span
            key={s}
            className="w-6 h-1.5 rounded-full transition-colors"
            style={{
              backgroundColor: s <= step ? 'var(--primary)' : 'var(--border)',
            }}
          />
        ))}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {step === 1 && (
          <Button
            label={t('Next')}
            icon="pi pi-arrow-right"
            iconPos="right"
            size="small"
            className="p-button-text"
            onClick={() => (media.length > 0 ? setStep(2) : setStep(3))}
          />
        )}
        {step === 2 && (
          <Button
            label={t('Next')}
            icon="pi pi-arrow-right"
            iconPos="right"
            size="small"
            onClick={goNextFromCrop}
            disabled={media.length === 0}
          />
        )}
        {step === 3 && (
          <Button
            label={uploading ? t('Sharing') : t('Share')}
            icon={uploading ? 'pi pi-spin pi-spinner' : 'pi pi-send'}
            size="small"
            onClick={sharePostSafe}
            disabled={uploading}
          />
        )}
      </div>
    </div>
  );

  const lightboxItemTemplate = (item: { url?: string; name?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.url || ''} alt={item.name || ''} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
  );

  const lightboxThumbnailTemplate = (item: { url?: string; name?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.url || ''} alt={item.name || ''} style={{ width: '80px', height: '80px', objectFit: 'cover' }} />
  );

  return (
    <Dialog
      visible={visible}
      onHide={handleClose}
      header={headerNode}
      modal
      style={{ width: '95vw', maxWidth: '960px', height: '88vh', maxHeight: '800px' }}
      className="rounded-2xl overflow-hidden shadow-2xl"
      contentClassName="!p-0 flex flex-col overflow-hidden"
    >
      {/* Upload progress bar */}
      {uploading && (
        <div className="w-full h-1 relative overflow-hidden shrink-0" style={{ backgroundColor: 'var(--border)' }}>
          <div className="absolute top-0 left-0 h-full animate-pulse w-full" style={{ backgroundColor: 'var(--primary)' }} />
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
        accept="image/*"
        multiple
        onChange={onFileSelect}
        className="hidden"
      />

      {/* STEP 1: Pick media */}
      {step === 1 && (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-6 overflow-y-auto">
          {media.length === 0 ? (
            <div
              role="button"
              tabIndex={0}
              onClick={triggerFilePicker}
              onKeyDown={(e) => e.key === 'Enter' && triggerFilePicker()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className="w-full max-w-xl border-2 border-dashed rounded-2xl h-[380px] flex items-center justify-center cursor-pointer transition-colors"
              style={{
                borderColor: isDragging ? 'var(--primary)' : 'var(--border)',
                backgroundColor: isDragging ? 'var(--primary-subtle)' : 'var(--bg)',
              }}
            >
              <div className="text-center space-y-3 px-6" style={{ color: 'var(--text-secondary)' }}>
                <div
                  className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center"
                  style={{ backgroundColor: 'var(--primary-subtle)', color: 'var(--primary)' }}
                >
                  <i className="pi pi-images text-3xl" />
                </div>
                <div className="text-lg font-semibold" style={{ color: 'var(--text)' }}>
                  {t('DragDrop')}
                </div>
                <div className="text-sm">{t('OrSelect')}</div>
                <div className="pt-2">
                  <Button
                    label={t('ChoosePhotos')}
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
            <div className="w-full max-w-2xl space-y-4">
              <div className="flex items-center justify-between text-sm" style={{ color: 'var(--text-secondary)' }}>
                <span>{t('SelectedCount', { count: media.length })}</span>
                <div className="flex gap-2">
                  <Button label={t('AddPhotos')} icon="pi pi-plus" size="small" outlined onClick={triggerFilePicker} />
                  <Button
                    label={t('ClearAll')}
                    icon="pi pi-trash"
                    size="small"
                    className="p-button-danger p-button-text"
                    onClick={() => {
                      setMedia([]);
                      setCropPixelsByIndex({});
                      setCroppedPreviewByIndex({});
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {media.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="relative group aspect-square rounded-xl overflow-hidden border cursor-pointer"
                    style={{ borderColor: 'var(--border)' }}
                    onClick={() => {
                      setActiveIndex(idx);
                      setStep(2);
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mediaPreviewUrls[idx]}
                      alt={f.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2">
                      <span className="bg-black/70 text-white text-xs px-2 py-0.5 rounded-full">
                        {t('ClickToEdit')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeMediaAt(idx);
                      }}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-red-600/90 text-white hover:bg-red-600 grid place-items-center shadow-md transition-transform hover:scale-110"
                      title={t('RemovePhoto')}
                      aria-label={t('RemovePhoto')}
                    >
                      <i className="pi pi-times text-xs" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: Crop */}
      {step === 2 && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_280px] overflow-hidden">
          {/* Left: crop area */}
          <div className="relative bg-black flex flex-col justify-between overflow-hidden min-h-[320px]">
            <div className="relative flex-1 w-full flex items-center justify-center p-4 overflow-hidden">
              <div
                className="relative w-full max-w-[560px] max-h-full"
                style={{ aspectRatio: ASPECTS[aspectKey], maxHeight: '100%' }}
              >
                {mediaPreviewUrls[activeIndex] && (
                  <Cropper
                    image={mediaPreviewUrls[activeIndex]}
                    crop={crop}
                    zoom={zoom}
                    aspect={ASPECTS[aspectKey]}
                    onCropChange={setCrop}
                    onZoomChange={setZoom}
                    onCropComplete={onCropComplete}
                    showGrid={false}
                    objectFit="contain"
                  />
                )}
              </div>
            </div>

            {/* Bottom thumbnails strip */}
            <div className="p-3 bg-black/75 backdrop-blur-sm border-t border-white/10 z-10">
              <div className="flex items-center gap-2 overflow-x-auto">
                {media.map((f, idx) => (
                  <div key={`${f.name}-${idx}`} className="relative shrink-0 group">
                    <button
                      type="button"
                      onClick={async () => {
                        await applyCropForCurrent();
                        setActiveIndex(idx);
                        setCrop({ x: 0, y: 0 });
                        setZoom(1);
                      }}
                      className={`relative w-14 h-14 rounded-lg overflow-hidden border-2 block transition-all ${
                        idx === activeIndex ? 'ring-2 ring-white/40' : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ borderColor: idx === activeIndex ? 'var(--primary)' : 'transparent' }}
                      title={f.name}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={mediaPreviewUrls[idx]} alt={f.name} className="w-full h-full object-cover" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeMediaAt(idx);
                      }}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white grid place-items-center opacity-0 group-hover:opacity-100 hover:scale-110 transition-all shadow-md"
                      title={t('RemovePhoto')}
                      aria-label={t('RemovePhoto')}
                    >
                      <i className="pi pi-times text-[10px]" />
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={triggerFilePicker}
                  className="w-14 h-14 rounded-lg border border-dashed border-white/40 text-white flex items-center justify-center shrink-0 hover:bg-white/10 transition-colors"
                  title={t('AddPhotos')}
                  aria-label={t('AddPhotos')}
                >
                  <i className="pi pi-plus text-sm" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: controls */}
          <div
            className="border-t lg:border-t-0 lg:border-l p-4 space-y-5 overflow-y-auto"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-secondary)' }}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                  {t('Zoom')}
                </span>
                <span className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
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

            <div className="space-y-2">
              <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {t('AspectRatio')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['square', 'portrait', 'landscape'] as AspectKey[]).map((k) => {
                  const active = aspectKey === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setAspectKey(k)}
                      className="px-3 py-2 rounded-xl border text-sm font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--primary)' : 'var(--border)',
                        backgroundColor: active ? 'var(--primary-subtle)' : 'transparent',
                        color: active ? 'var(--primary)' : 'var(--text)',
                      }}
                    >
                      {k === 'square' ? '1:1' : k === 'portrait' ? '4:5' : '16:9'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border)' }}>
              <Button
                label={t('RemovePhoto')}
                icon="pi pi-trash"
                className="p-button-text p-button-danger w-full"
                onClick={() => removeMediaAt(activeIndex)}
              />
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Details */}
      {step === 3 && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_360px] overflow-hidden">
          {/* Left preview */}
          <div className="bg-black flex flex-col items-center justify-center p-4 overflow-hidden min-h-[260px]">
            {media.length > 0 ? (
              <div className="w-full max-w-[500px] flex flex-col items-center">
                <Galleria
                  value={media.map((f, idx) => ({ url: displayUrls[idx], name: f.name }))}
                  numVisible={5}
                  circular
                  showItemNavigators={media.length > 1}
                  showThumbnails={media.length > 1}
                  item={(item) => (
                    <div className="w-full flex items-center justify-center" style={{ aspectRatio: ASPECTS[aspectKey], maxHeight: '52vh' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.url || ''}
                        alt={item.name || ''}
                        className="w-full h-full object-contain cursor-pointer"
                        onClick={() => {
                          const idx = displayUrls.indexOf(item.url || '');
                          openLightboxOriginal(idx >= 0 ? idx : 0);
                        }}
                      />
                    </div>
                  )}
                  thumbnail={(item) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.url || ''} alt={item.name || ''} style={{ width: '64px', height: '64px', objectFit: 'cover' }} />
                  )}
                  style={{ width: '100%' }}
                />

                <div className="mt-3 flex gap-2 justify-end w-full">
                  <Button label={t('EditCrop')} icon="pi pi-crop" size="small" outlined onClick={() => setStep(2)} />
                  <Button label={t('AddPhotos')} icon="pi pi-plus" size="small" onClick={triggerFilePicker} />
                </div>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={triggerFilePicker}
                onKeyDown={(e) => e.key === 'Enter' && triggerFilePicker()}
                className="w-full max-w-sm border-2 border-dashed border-white/25 rounded-2xl p-8 text-center text-white/80 hover:border-white/50 hover:bg-white/5 transition-colors cursor-pointer space-y-2"
              >
                <i className="pi pi-images text-3xl opacity-70" />
                <div className="text-sm font-medium">{t('UploadPhotos')}</div>
                <div className="text-xs opacity-60">{t('OrSelect')}</div>
              </div>
            )}
          </div>

          {/* Right meta form */}
          <div
            className="border-t lg:border-t-0 lg:border-l p-4 space-y-5 overflow-y-auto"
            style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-secondary)' }}
          >
            <div>
              <label className="block text-sm font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
                {t('CaptionLabel')}
              </label>
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={t('Caption')}
                className="w-full p-3 border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/40"
                style={{
                  backgroundColor: 'var(--input-bg)',
                  borderColor: 'var(--input-border)',
                  color: 'var(--text)',
                }}
                maxLength={2200}
                rows={4}
              />
              <div className="text-xs mt-1 text-right" style={{ color: 'var(--text-secondary)' }}>
                {caption.length}/2200
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
                {t('TagsLabel')}
              </label>
              <Chips
                value={tags}
                onChange={(e) => setTags((e.value || []).filter((tag: string) => tag.trim() !== ''))}
                separator=","
                placeholder={t('AddTags')}
                className="w-full"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>
                {t('Privacy')}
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
                        borderColor: active ? 'var(--primary)' : 'var(--border)',
                        backgroundColor: active ? 'var(--primary-subtle)' : 'transparent',
                      }}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: active ? 'var(--primary)' : 'var(--bg-hover)',
                          color: active ? '#fff' : 'var(--text-secondary)',
                        }}
                      >
                        <i className={`${opt.icon} text-sm`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                          {opt.label}
                        </div>
                        <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {opt.description}
                        </div>
                      </div>
                      {active && <i className="pi pi-check text-sm" style={{ color: 'var(--primary)' }} />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
                {t('LocationLabel')}
              </label>
              <LocationIQAutoComplete
                apiKey={process.env.NEXT_PUBLIC_LOCATIONIQ_API_KEY || ''}
                onSelect={(place) => setSelectedPlace(place)}
                placeholder={t('AddLocation')}
                className="mb-2"
              />
              {selectedPlace && (
                <div
                  className="p-3 rounded-xl text-sm border flex items-start justify-between gap-2"
                  style={{ backgroundColor: 'var(--primary-subtle)', borderColor: 'var(--primary)' }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {selectedPlace.placeName}
                    </div>
                    <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <span className="font-medium">{t('Coordinates')}:</span> {selectedPlace.coordinates.join(', ')}
                    </div>
                    <div className="mt-1 text-xs">
                      <a
                        href={`https://www.google.com/maps?q=${selectedPlace.coordinates[1]},${selectedPlace.coordinates[0]}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline break-words"
                        style={{ color: 'var(--primary)' }}
                      >
                        {selectedPlace.fullAddress}
                      </a>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPlace(null)}
                    className="opacity-60 hover:opacity-100 shrink-0"
                    style={{ color: 'var(--text)' }}
                    aria-label={t('Cancel')}
                  >
                    <i className="pi pi-times text-xs" />
                  </button>
                </div>
              )}
            </div>

            <div className="pt-2 flex items-center gap-2 border-t" style={{ borderColor: 'var(--border)' }}>
              <Button label={t('Cancel')} className="p-button-text" onClick={handleClose} disabled={uploading} />
              <span className="flex-1" />
              <Button
                label={uploading ? t('Sharing') : t('Share')}
                icon={uploading ? 'pi pi-spin pi-spinner' : 'pi pi-send'}
                onClick={sharePostSafe}
                disabled={uploading}
              />
            </div>
          </div>
        </div>
      )}

      {/* Lightbox: ALWAYS ORIGINAL */}
      {lightboxActive && (
        <Galleria
          value={media.map((file, idx) => ({ url: mediaPreviewUrls[idx], name: file.name }))}
          activeIndex={lightboxActiveIndex}
          fullScreen
          showItemNavigators
          showThumbnails
          item={lightboxItemTemplate}
          thumbnail={lightboxThumbnailTemplate}
          onHide={() => setLightboxActive(false)}
          style={{ background: 'rgba(0,0,0,0.9)' }}
        />
      )}
    </Dialog>
  );
};

export default InstagramPostDialog;
