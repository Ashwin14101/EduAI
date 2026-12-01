declare module "@/lib/talkinghead/lipsync-en.mjs" {
  export class LipsyncEn {
    constructor();
    preProcessText(s: string): string;
    wordsToVisemes(w: string): {
      words: string;
      visemes: string[];
      times: number[];
      durations: number[];
    };
  }
}
