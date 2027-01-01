"use client";

import { Dialog } from "primereact/dialog";
import { Button } from "primereact/button";
import { useTranslations } from "next-intl";

interface AvatarOrStoryDialogProps {
  visible: boolean;
  onHide: () => void;
  onAvatarClick: () => void;
  onStoriesClick: () => void;
  profileName: string;
  hasStories: boolean;
}

export default function AvatarOrStoryDialog({
  visible,
  onHide,
  onAvatarClick,
  onStoriesClick,
  profileName,
  hasStories,
}: AvatarOrStoryDialogProps) {
  const t = useTranslations("Stories");

  const headerNode = (
    <div className="flex items-center gap-2.5">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
        style={{ backgroundColor: "var(--primary)" }}
      >
        <i className="pi pi-user text-sm" />
      </div>
      <div className="min-w-0">
        <h3 className="text-base font-semibold truncate" style={{ color: "var(--text)" }}>
          {t("AvatarOrStoryTitle")}
        </h3>
        <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
          {t("AvatarOrStorySubtitle", { name: profileName })}
        </p>
      </div>
    </div>
  );

  return (
    <Dialog
      header={headerNode}
      visible={visible}
      onHide={onHide}
      style={{ width: "90vw", maxWidth: "420px" }}
      className="rounded-2xl overflow-hidden shadow-2xl"
      modal
      dismissableMask
      footer={
        <div className="flex justify-end">
          <Button label={t("Cancel")} className="p-button-text" onClick={onHide} />
        </div>
      }
    >
      <div className="space-y-3">
        <button
          type="button"
          onClick={onAvatarClick}
          className="w-full flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: "var(--border)" }}
        >
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: "var(--primary-subtle)", color: "var(--primary)" }}
          >
            <i className="pi pi-user text-base" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold" style={{ color: "var(--text)" }}>
              {t("ViewAvatar")}
            </div>
            <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {t("ViewAvatarDesc")}
            </div>
          </div>
          <i className="pi pi-chevron-right text-xs opacity-60" style={{ color: "var(--text-secondary)" }} />
        </button>

        {hasStories && (
          <button
            type="button"
            onClick={onStoriesClick}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: "var(--primary)", backgroundColor: "var(--primary-subtle)" }}
          >
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: "var(--primary)" }}
            >
              <i className="pi pi-bolt text-base" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                {t("ViewStories")}
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {t("ViewStoriesDesc")}
              </div>
            </div>
            <i className="pi pi-chevron-right text-xs" style={{ color: "var(--primary)" }} />
          </button>
        )}

        <p className="text-center text-xs pt-1" style={{ color: "var(--text-secondary)" }}>
          {hasStories ? t("StoriesAvailableHint") : t("NoActiveStoriesHint")}
        </p>
      </div>
    </Dialog>
  );
}
