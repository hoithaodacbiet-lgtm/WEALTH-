export interface ParsedApiResponse<T> {
  data: T | null;
  isJson: boolean;
  error: string | null;
}

const STATIC_HOST_MESSAGE =
  'Máy chủ xử lý đăng nhập chưa hoạt động trên địa chỉ web này. Nếu bạn đang mở bản web tĩnh (như Netlify), vui lòng mở đường link ứng dụng có máy chủ backend (xuất bản trực tiếp từ AI Studio) để đăng nhập và lưu thông tin khách hàng.';

/**
 * Safely parses JSON from API responses and prevents raw
 * `Unexpected token '<', "<!DOCTYPE "...` errors when a static host
 * rewrites `/api/*` requests to `index.html`.
 */
export async function readApiJson<T>(res: Response): Promise<ParsedApiResponse<T>> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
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
