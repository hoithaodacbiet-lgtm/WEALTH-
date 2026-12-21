export interface ParsedApiResponse<T> {
  data: T | null;
  isJson: boolean;
  error: string | null;
}

const STATIC_HOST_MESSAGE =
  'Máy chủ xử lý đăng nhập chưa hoạt động trên địa chỉ web này (lỗi 404/HTML). Hãy bấm Publish trong AI Studio để xuất bản đầy đủ cả máy chủ backend và mở đúng đường link mới được tạo (bản tĩnh trên Netlify không chạy được đăng nhập và lưu dữ liệu).';

/**
 * Safely parses JSON from API responses and prevents raw
 * `Unexpected token '<', "<!DOCTYPE "...` errors when a static host
 * or missing backend returns HTML instead of JSON.
 */
export async function readApiJson<T>(res: Response): Promise<ParsedApiResponse<T>> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status >= 500) {
      return {
        data: null,
        isJson: false,
        error: `Máy chủ đang gặp sự cố (HTTP ${res.status}). Vui lòng thử lại sau ít phút.`,
      };
    }
    return {
      data: null,
      isJson: false,
      error: STATIC_HOST_MESSAGE,
    };
  }

  try {
    const data = (await res.json()) as T;
    return { data, isJson: true, error: null };
  } catch {
    return {
      data: null,
      isJson: false,
      error: 'Phản hồi từ máy chủ không hợp lệ. Vui lòng thử lại.',
    };
  }
}

export { STATIC_HOST_MESSAGE };
