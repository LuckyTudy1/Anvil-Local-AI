import { FileManager } from "@/components/portal/file-manager";
import { PortalHeader } from "@/components/portal/shell";
import { requireClient } from "@/lib/auth";
import { getPortalFiles } from "@/server/portal-queries";

export default async function FilesPage() {
  const session = await requireClient();
  const files = await getPortalFiles(session.clientId);

  return (
    <>
      <PortalHeader
        index="03"
        title="Files"
        lede="Logos, brand assets, photography, copy — anything that helps. Deliverables we send you land here too, and everything stays available after handover."
      />
      <div className="px-6 py-10 lg:px-10">
        <FileManager
          files={files.map((file) => ({
            id: file.id,
            name: file.name,
            kind: file.kind,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            url: file.url,
            uploadedBy: file.uploadedBy,
            createdAt: file.createdAt.toISOString(),
          }))}
        />
      </div>
    </>
  );
}
