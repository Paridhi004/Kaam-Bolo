import { describe, expect, it } from "vitest";
import { getSpeechNotice, selectSpeechVoice } from "../voiceProvider";

const voices = [
  { name: "Microsoft David", lang: "en-US", default: true },
  { name: "Microsoft Heera", lang: "en-IN", default: false },
  { name: "Hindi voice", lang: "hi-IN", default: false },
];

describe("browser speech voice selection", () => {
  it("uses a Hindi voice when available and Indian English as the Hindi fallback", () => {
    expect(selectSpeechVoice(voices, "hi-IN")?.name).toBe("Hindi voice");
    expect(selectSpeechVoice(voices.slice(0, 2), "hi-IN")?.name).toBe("Microsoft Heera");
  });

  it("does not warn when Hindi is available and warns when it is missing", () => {
    expect(getSpeechNotice(voices, "hi-IN")).toBeNull();
    expect(getSpeechNotice(voices.slice(0, 2), "hi-IN")).toMatch(/Indian English voice/);
    expect(getSpeechNotice(voices.slice(0, 2), "en-IN")).toBeNull();
  });
});
