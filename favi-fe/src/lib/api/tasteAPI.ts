import { fetchWrapper } from "@/lib/fetchWrapper";

export type OnboardingImage = {
  postId: string;
  mediaUrl: string;
  groupIndex: number;
};

export const tasteAPI = {
  getOnboardingStatus: () => fetchWrapper.get<{ completed: boolean }>("/taste/onboarding-status"),
  getOnboardingGrid: () => fetchWrapper.get<OnboardingImage[]>("/taste/onboarding-grid"),
  submitOnboarding: (postIds: string[]) => fetchWrapper.post("/taste/onboarding", { postIds }),
};
