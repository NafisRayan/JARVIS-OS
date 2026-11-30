import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import PhantomSettings from "@/components/phantom/PhantomSettings";

export const instant = false;
export const metadata = { title: "JARVIS // PHANTOM // SETTINGS" };

export default async function PhantomSettingsPage() {
  await connection();
  const s = await getSettings();
  return (
    <PhantomSettings
      initial={{
        baseUrl: s.baseUrl,
        apiKey: s.apiKey,
        model: s.model,
        visionCapable: s.visionCapable,
        toolCapable: s.toolCapable,
        codeExecution: s.codeExecution,
        ttsVoice: s.ttsVoice,
        sttApiKey: s.sttApiKey,
        location: s.location,
        embeddingsModel: s.embeddingsModel,
        imageMode: s.imageMode,
        imageModel: s.imageModel,
        videoModel: s.videoModel,
      }}
    />
  );
}
