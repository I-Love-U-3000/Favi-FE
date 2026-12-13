import { fetchWrapper } from "@/lib/fetchWrapper";

export type OnboardingImage = {
  postId: string;
  mediaUrl: string;
  groupIndex: number;
};

export type TasteCluster = {
  id: string;
  label: string;
  weight: number;
  locked: boolean;
  images?: { postId: string; mediaUrl: string }[];
};

export type TasteProfile = { profileId: string; clusters: TasteCluster[]; version: number };

export const tasteAPI = {
  addImages: (id: string, postIds: string[]) => fetchWrapper.post<TasteProfile>(`/taste/clusters/${encodeURIComponent(id)}/images`, { postIds }),
  match: (postIds: string[]) => fetchWrapper.post<{ clusterId: string | null; label: string; similarity: number; threshold: number }>("/taste/clusters/match", { postIds }),
  getProfile: () => fetchWrapper.get<TasteProfile>("/taste/profile"),
  patchCluster: (id: string, body: { label?: string; locked?: boolean }) =>
    fetchWrapper.patch<TasteProfile>(`/taste/clusters/${encodeURIComponent(id)}`, body),
  deleteCluster: (id: string) => fetchWrapper.del<TasteProfile>(`/taste/clusters/${encodeURIComponent(id)}`),
  fromKeyword: (text: string) => fetchWrapper.post<TasteProfile>("/taste/clusters/from-keyword", { text }),
  fromImages: (postIds: string[]) => fetchWrapper.post<TasteProfile>("/taste/clusters/from-images", { postIds }),
  getOnboardingStatus: () => fetchWrapper.get<{ completed: boolean }>("/taste/onboarding-status"),
  getOnboardingGrid: () => fetchWrapper.get<OnboardingImage[]>("/taste/onboarding-grid"),
  submitOnboarding: (postIds: string[]) => fetchWrapper.post("/taste/onboarding", { postIds }),
};
