/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from "@google/genai";
import { SYSTEM_PROMPT } from "../constants";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface AnnotationResult {
  text: string;
}

export async function annotateAudio(
  audioFile: File, 
  isSimplified: boolean = false,
  isSimplifiedSegmentation: boolean = false,
  isHighAccuracy: boolean = false,
  isInstrumental: boolean = false
): Promise<string> {
  const base64Data = await fileToBase64(audioFile);
  const mimeType = audioFile.type;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        parts: [
          { text: `Please annotate this audio track according to the provided rules. 
            ${isSimplified ? "MODE: SIMPLIFIED TONE." : ""}
            ${isSimplifiedSegmentation ? "MODE: MACRO-ONLY SEGMENTATION (Focus only on major shifts, avoid over-segmentation)." : ""}
            ${isHighAccuracy ? "MODE: HIGH ACCURACY SEGMENTATION (Provide granular micro-analysis of shifts)." : ""}
            ${isInstrumental ? "MODE: INSTRUMENTAL FOCUS. The track is an instrumental. Ensure high accuracy in segmentation with simplified, human annotator notes. Focus specifically on the instrumental elements, omitting any vocal analysis." : ""}` 
          },
          {
            inlineData: {
              data: base64Data,
              mimeType: mimeType,
            },
          },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT + 
        (isSimplified ? "\n\nMODE: SIMPLIFIED TONE" : "") +
        (isSimplifiedSegmentation ? "\n\nMODE: SIMPLIFIED SEGMENTATION (Macro-only)" : "") +
        (isHighAccuracy ? "\n\nMODE: HIGH ACCURACY SEGMENTATION (Hyper-granular)" : "") +
        (isInstrumental ? "\n\nMODE: INSTRUMENTAL FOCUS. High accuracy segmentation, simplified human annotator notes, omit vocal analysis." : ""),
      temperature: 0.7,
      tools: [{ googleSearch: {} }],
    },
  });

  return response.text || "No annotation generated.";
}

export async function refineAnnotation(
  audioFile: File, 
  previousResult: string, 
  feedback: string,
  isSimplified: boolean = false,
  isSimplifiedSegmentation: boolean = false,
  isHighAccuracy: boolean = false,
  isInstrumental: boolean = false
): Promise<string> {
  const base64Data = await fileToBase64(audioFile);
  const mimeType = audioFile.type;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        parts: [
          { text: `Here is the previous analysis: \n\n${previousResult}\n\nUser Feedback: ${feedback}\n\nPlease regenerate the annotation, correcting the inaccuracies mentioned in the feedback while maintaining the overall professional tone and format. 
            ${isSimplified ? "MODE: SIMPLIFIED TONE." : ""}
            ${isSimplifiedSegmentation ? "MODE: MACRO-ONLY SEGMENTATION." : ""}
            ${isHighAccuracy ? "MODE: HIGH ACCURACY SEGMENTATION." : ""}
            ${isInstrumental ? "MODE: INSTRUMENTAL FOCUS. High accuracy segmentation with simplified, human annotator notes. Omit vocals." : ""}` 
          },
          {
            inlineData: {
              data: base64Data,
              mimeType: mimeType,
            },
          },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT + 
        "\n\nCRITICAL: Adjust the analysis based on the User Feedback provided. If specific segment times or instruments were mentioned as wrong, prioritize those corrections." + 
        (isSimplified ? "\n\nMODE: SIMPLIFIED TONE" : "") +
        (isSimplifiedSegmentation ? "\n\nMODE: SIMPLIFIED SEGMENTATION" : "") +
        (isHighAccuracy ? "\n\nMODE: HIGH ACCURACY SEGMENTATION" : "") +
        (isInstrumental ? "\n\nMODE: INSTRUMENTAL FOCUS. High accuracy segmentation, simplified human annotator notes, omit vocal analysis." : ""),
      temperature: 0.4, // Slightly lower temperature for refinement
      tools: [{ googleSearch: {} }],
    },
  });

  return response.text || "No refinement generated.";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const base64String = reader.result as string;
      // Remove data:*/*;base64,
      resolve(base64String.split(",")[1]);
    };
    reader.onerror = (error) => reject(error);
  });
}
