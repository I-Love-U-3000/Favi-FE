"use client";

import StoryDialog from "@/components/StoryDialog";

interface StoryCreateDialogProps {
  visible: boolean;
  onHide: () => void;
  onStoryCreated: () => void;
}

/**
 * Wrapper around StoryDialog to keep a single unified story creation UI.
 */
export default function StoryCreateDialog({
  visible,
  onHide,
  onStoryCreated,
}: StoryCreateDialogProps) {
  return (
    <StoryDialog
      visible={visible}
      onHide={onHide}
      onSuccess={onStoryCreated}
    />
  );
}
