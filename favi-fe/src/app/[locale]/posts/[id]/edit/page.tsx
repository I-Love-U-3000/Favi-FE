"use client";

import { useParams } from "next/navigation";
import { useRouter } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import EditPostDialog from "@/components/EditPostDialog";
import { useState } from "react";

export default function EditPostPage() {
  const params = useParams() as any;
  const router = useRouter();
  const t = useTranslations("PostDialog");
  const id = Array.isArray(params?.id) ? params.id[0] : String(params?.id || "");
  const [dialogVisible, setDialogVisible] = useState(true);

  const handleHide = () => {
    setDialogVisible(false);
    router.back();
  };

  if (!id) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ color: "var(--text)" }}>
        <div className="text-red-500 text-sm font-medium">{t("InvalidPostId")}</div>
      </div>
    );
  }

  return <EditPostDialog visible={dialogVisible} onHide={handleHide} postId={id} />;
}
