# C22 — Chip lý do trên feed

`PostListItem` trong `/[locale]/home` hiển thị chip theo `PostResponse.reason.code`:
taste → “Giống gu '<label>'”, social → “Từ người bạn theo dõi”,
explore → “Bài mới đang tìm khán giả”, new → “Bài mới”. Có bản dịch VI/EN.
Không dùng `reason.text` từ BE vì chuỗi cần theo locale đang chọn.

Chip taste dùng Link theo locale tới `/taste#cluster-<clusterId>`.
C21 chịu trách nhiệm trang taste và đặt `id="cluster-<clusterId>"` trên thẻ cụm.
Thiếu label dùng “Giống gu của bạn”; thiếu clusterId hiển thị chip dạng văn bản.
Reason null/thiếu hoặc code không hỗ trợ không render, giữ layout feed cũ.
Chip xuống dòng với nhãn dài, hỗ trợ bàn phím qua link.

`postAPI.getFeed` giữ fetchWrapper hiện có, chuẩn hóa `data`/`size` của BE thành
`items`/`pageSize`, vẫn nhận payload cũ. Gửi cả size và pageSize để tương thích
hai nhánh feed. Không thêm request, không thay BE hoặc mock FeedCard.

Kiểm tra: `node tests/feed-reason.cjs`, `node tests/taste-onboarding.cjs`,
`npm run build` từ `favi-fe/`. Không khởi động dev server hoặc thay trạng thái stack.

Kết quả C22: cả hai test và production build pass; `git diff --check` pass.
Build bỏ qua type validation/lint theo cấu hình Next.js sẵn có.
Chưa kiểm UI/E2E; trang taste và anchor đích do C21 cung cấp.
Node/npm dùng `C:\nvm4w\nodejs` ngoài sandbox theo cách kiểm C20 (E14 đã biết).
