import { DataView } from "@/components/basic/data/DataView";

/** Thin route wrapper — the data UI lives in components/basic/data/
 * (mirroring components/os/data/), in the /basic skin. */
export default function DataPage() {
  return <DataView />;
}
