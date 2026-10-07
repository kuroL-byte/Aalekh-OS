import { toast } from 'sonner';

export const studioToast = {
  success: (message: string, description?: string) => {
    toast.success(message, {
      description,
      className: 'studio-toast studio-toast-success',
    });
  },
  error: (message: string, description?: string) => {
    toast.error(message, {
      description,
      className: 'studio-toast studio-toast-error',
    });
  },
  info: (message: string, description?: string) => {
    toast.info(message, {
      description,
      className: 'studio-toast studio-toast-info',
    });
  },
};