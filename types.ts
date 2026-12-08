export enum Role {
  USER = 'user',
  MODEL = 'model',
  SYSTEM = 'system'
}

export interface ChatMessage {
  id: string;
  role: Role;
  text: string;
  image?: string; // Base64
  audio?: string; // Base64 for voice inputs
  isThinking?: boolean;
  groundingUrls?: Array<{url: string, title: string}>;
  suggestions?: string[];
}

export enum AppMode {
  CHAT = 'chat',
  LIVE = 'live',
  STUDIO = 'studio' // For image gen/edit
}

export interface ModelConfig {
  useSearch: boolean;
  useThinking: boolean;
  useFast: boolean;
}

export interface GeneratedImage {
  url: string;
  prompt: string;
}