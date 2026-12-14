import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { useAuth } from "@/features/auth"
import { fetchPatientFile } from "../api/patient-files"
import { patientFilesKeys } from "../api/query-keys"

/** Keep neither the signed URL nor its bytes after the last viewer closes. */
export function useFilePreview(fileId: string | null) {
  const { userId, role } = useAuth()
  const query = useQuery({
    queryKey: patientFilesKeys.preview({ userId: userId ?? "", role }, fileId),
    enabled: Boolean(userId && fileId),
    queryFn: ({ signal }) => fetchPatientFile(fileId!, "inline", signal),
    gcTime: 0,
  })
  const [preview, setPreview] = useState<{ blob: Blob; url: string }>()
  // Object URL lifecycle is an external resource: create/revoke follows blob identity.
  useEffect(() => {
    const blob = query.data
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setPreview({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [query.data])
  return {
    url: preview && preview.blob === query.data ? preview.url : null,
    failed: query.isError,
    retry: query.refetch,
  }
}
