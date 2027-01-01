"use client";

import { useRef, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useOverlay } from "@/components/RootProvider";
import postAPI from "@/lib/api/postAPI";

type PostMenuDialogProps = {
  postId: string;
  onEdit?: () => void;
  onDeleted?: () => void;
  onArchived?: () => void;
  onUnarchived?: () => void;
  isArchived?: boolean;
};

export default function PostMenuDialog({
  postId,
  onEdit,
  onDeleted,
  onArchived,
  onUnarchived,
  isArchived = false,
}: PostMenuDialogProps) {
  const t = useTranslations("PostMenu");
  const tPostActions = useTranslations("PostActions");
  const { confirm, showToast } = useOverlay();

  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!wrapperRef.current || wrapperRef.current.contains(event.target as Node)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const handleEdit = () => {
    setOpen(false);
    onEdit?.();
  };

  const handleArchive = () => {
    setOpen(false);
    confirm({
      header: isArchived ? t("unarchiveHeader") : t("archiveHeader"),
      message: isArchived ? t("unarchiveConfirm") : t("archiveConfirm"),
      icon: "pi pi-box",
      acceptLabel: isArchived ? tPostActions("Unarchive") : tPostActions("Archive"),
      rejectLabel: t("cancel"),
      acceptClassName: "rounded-xl px-4 py-2 text-sm",
      rejectClassName: "p-button-text rounded-xl px-4 py-2 text-sm",
      accept: async () => {
        try {
          setArchiving(true);
          if (isArchived) {
            await postAPI.unarchive(postId);
            showToast({
              severity: "success",
              summary: tPostActions("Unarchive"),
              detail: tPostActions("UnarchiveSuccess"),
              life: 3000,
            });
            onUnarchived?.();
          } else {
            await postAPI.archive(postId);
            showToast({
              severity: "success",
              summary: tPostActions("Archive"),
              detail: tPostActions("ArchiveSuccess"),
              life: 3000,
            });
            onArchived?.();
          }
        } catch (error: any) {
          showToast({
            severity: "error",
            summary: isArchived ? tPostActions("Unarchive") : tPostActions("Archive"),
            detail:
              error?.error ||
              error?.message ||
              (isArchived ? tPostActions("UnarchiveFailed") : tPostActions("ArchiveFailed")),
            life: 3000,
          });
        } finally {
          setArchiving(false);
        }
      },
    });
  };

  const handleDelete = () => {
    setOpen(false);
    confirm({
      header: t("deleteHeader"),
      message: t("deleteConfirm"),
      icon: "pi pi-trash",
      acceptLabel: t("delete"),
      rejectLabel: t("cancel"),
      acceptClassName: "p-button-danger rounded-xl px-4 py-2 text-sm",
      rejectClassName: "p-button-text rounded-xl px-4 py-2 text-sm",
      accept: async () => {
        try {
          setDeleting(true);
          await postAPI.delete(postId);
          showToast({
            severity: "success",
            summary: t("deleteHeader"),
            detail: t("deleteSuccess"),
            life: 3000,
          });
          onDeleted?.();
        } catch (error: any) {
          showToast({
            severity: "error",
            summary: t("deleteHeader"),
            detail: error?.error || error?.message || t("deleteFailed"),
            life: 3000,
          });
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <style>{`
        .post-menu-btn:hover { background-color: var(--bg-hover) !important; }
        .post-menu-delete:hover { background-color: rgba(248, 113, 113, 0.1) !important; }
      `}</style>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="p-2 rounded-full post-menu-btn transition-colors"
        aria-label={t("moreOptions")}
      >
        <i className="pi pi-ellipsis-h" style={{ color: "var(--text-secondary)" }} />
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 z-50 w-48 overflow-hidden rounded-xl border shadow-lg text-sm"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="py-1">
            <button
              type="button"
              onClick={handleEdit}
              disabled={deleting || archiving}
              className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm post-menu-btn transition-colors disabled:opacity-50"
              style={{ color: "var(--text)" }}
            >
              <i className="pi pi-pencil" style={{ color: "var(--text-secondary)" }} />
              <span>{t("edit")}</span>
            </button>

            <button
              type="button"
              onClick={handleArchive}
              disabled={deleting || archiving}
              className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm post-menu-btn transition-colors disabled:opacity-50"
              style={{ color: "var(--text)" }}
            >
              {archiving ? (
                <i className="pi pi-spin pi-spinner" style={{ color: "var(--text-secondary)" }} />
              ) : (
                <i className="pi pi-box" style={{ color: "var(--text-secondary)" }} />
              )}
              <span>{isArchived ? tPostActions("Unarchive") : tPostActions("Archive")}</span>
            </button>

            <div className="my-1 mx-4 border-t" style={{ borderColor: "var(--border)" }} />

            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting || archiving}
              className="flex items-center gap-3 w-full px-4 py-2.5 text-left text-sm post-menu-delete transition-colors disabled:opacity-50"
              style={{ color: "var(--error)" }}
            >
              {deleting ? (
                <i className="pi pi-spin pi-spinner" />
              ) : (
                <i className="pi pi-trash" />
              )}
              <span>{deleting ? t("deleting") : t("delete")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
