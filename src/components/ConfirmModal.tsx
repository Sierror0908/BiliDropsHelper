import React from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Modal } from "./ui";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = "确认删除",
  busy = false,
  onCancel,
  onConfirm,
}) => (
  <Modal
    open={open}
    onClose={onCancel}
    dismissible={!busy}
    width="sm"
    title={title}
    icon={<AlertTriangle className="h-5 w-5 shrink-0 text-rose-500" />}
    footer={
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className="btn btn-secondary">
          取消
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className="btn btn-danger">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel}
        </button>
      </div>
    }
  >
    <p className="text-sm leading-relaxed text-sub">{description}</p>
  </Modal>
);
