import { toast as sonnerToast } from "sonner";
import { Toaster as UiToaster } from "@/components/ui/sonner";

export function Toaster() {
  return <UiToaster />;
}

export const toast = {
  success(message: string): void {
    sonnerToast.success(message);
  },
  error(message: string): void {
    sonnerToast.error(message);
  },
};
