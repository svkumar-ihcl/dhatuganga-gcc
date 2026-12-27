import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present, then service-local .env if present.
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export interface VoiceAgentEnv {
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
  geminiApiKey: string | null;
  geminiLiveModel: string;
}

function isRealSecret(value: string | undefined, placeholderFragment: string): string | null {
  if (!value || value.trim() === "" || value.includes(placeholderFragment)) {
    return null;
  }
  return value.trim();
}

export function loadEnv(): VoiceAgentEnv {
  return {
    supabaseUrl: isRealSecret(process.env.SUPABASE_URL, "your-project-ref"),
    supabaseServiceRoleKey: isRealSecret(
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      "your-supabase-service-role-key"
    ),
    geminiApiKey: isRealSecret(process.env.GEMINI_API_KEY, "your-gemini-api-key"),
    geminiLiveModel:
      process.env.GEMINI_LIVE_MODEL?.trim() || "models/gemini-2.5-flash-native-audio-latest",
  };
}
