declare module '@capacitor/filesystem' {
  export type PermissionState = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied' | 'limited';

  export interface CheckPermissionsResult {
    publicStorage: PermissionState;
  }

  export interface RequestPermissionsResult {
    publicStorage: PermissionState;
  }

  export interface FilesystemUri {
    uri: string;
  }

  export enum Directory {
    Documents = 'DOCUMENTS',
    Data = 'DATA',
    Cache = 'CACHE',
    External = 'EXTERNAL',
    ExternalStorage = 'EXTERNAL_STORAGE',
  }

  export enum Encoding {
    UTF8 = 'utf8',
    ASCII = 'ascii',
    UTF16 = 'utf16',
  }

  export interface WriteFileOptions {
    path: string;
    data: string | Blob | Uint8Array | ArrayBuffer;
    directory?: Directory;
    encoding?: Encoding;
    recursive?: boolean;
  }

  export interface MkdirOptions {
    path: string;
    directory?: Directory;
    recursive?: boolean;
  }

  export const Filesystem: {
    checkPermissions: () => Promise<CheckPermissionsResult>;
    requestPermissions: () => Promise<RequestPermissionsResult>;
    writeFile: (options: WriteFileOptions) => Promise<void>;
    getUri: (options: { path: string; directory?: Directory }) => Promise<FilesystemUri>;
    mkdir: (options: MkdirOptions) => Promise<void>;
  };
}
