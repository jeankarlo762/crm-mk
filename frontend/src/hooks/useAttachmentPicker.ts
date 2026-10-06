import { useState } from 'react'
import toast from 'react-hot-toast'

export interface PickedAttachment {
  name: string
  base64: string
}

// Limite alinhado ao MAX_ATTACHMENT_BYTES do backend (schemas/support.schema.ts).
export function useAttachmentPicker(maxSizeMb = 2) {
  const [attachment, setAttachment] = useState<PickedAttachment | null>(null)

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > maxSizeMb * 1024 * 1024) {
      toast.error(`Arquivo muito grande. Máx. ${maxSizeMb} MB`)
      return
    }
    const reader = new FileReader()
    reader.onload = () => setAttachment({ name: file.name, base64: (reader.result as string).split(',')[1] })
    reader.readAsDataURL(file)
  }

  function clear() {
    setAttachment(null)
  }

  return { attachment, handleFileChange, clear }
}
