/**
 * Minimal in-memory VS Code API mock used by Vitest (aliased as "vscode")
 * and by the built-bundle smoke test. Backed by the real filesystem for
 * workspace.fs so fixtures can be real temp directories.
 */
import * as nodeFs from "node:fs/promises";
import * as path from "node:path";

export enum FileType {
  Unknown = 0,
  File = 1,
  Directory = 2,
  SymbolicLink = 64
}

export enum StatusBarAlignment {
  Left = 1,
  Right = 2
}

export enum ConfigurationTarget {
  Global = 1,
  Workspace = 2,
  WorkspaceFolder = 3
}

export class Uri {
  scheme: string;
  fsPath: string;

  constructor(scheme: string, fsPath: string) {
    this.scheme = scheme;
    this.fsPath = fsPath;
  }

  get path(): string {
    return this.fsPath.replace(/\\/g, "/");
  }

  static file(p: string): Uri {
    return new Uri("file", path.resolve(p));
  }

  static parse(value: string): Uri {
    if (value.startsWith("file://")) return new Uri("file", value.slice("file://".length));
    return new Uri("https", value);
  }

  static joinPath(base: Uri, ...segments: string[]): Uri {
    return new Uri(base.scheme, path.join(base.fsPath, ...segments));
  }

  toString(): string {
    return this.scheme === "file" ? `file://${this.fsPath}` : this.fsPath;
  }
}

export interface MockMessage {
  level: "info" | "warning";
  message: string;
  items: string[];
  modal: boolean;
}

export interface MockStatusBarItem {
  text: string;
  tooltip: string;
  command: string;
  visible: boolean;
  show(): void;
  hide(): void;
  dispose(): void;
}

type QuickPickResponder = unknown | ((items: any[]) => unknown);

export const __mock = {
  config: new Map<string, unknown>(),
  configUpdates: [] as Array<{ key: string; value: unknown }>,
  clipboard: "",
  messages: [] as MockMessage[],
  responses: { info: [] as Array<string | undefined>, warning: [] as Array<string | undefined> },
  inputBoxResponses: [] as Array<string | undefined | ((options: any) => string | undefined)>,
  quickPickResponses: [] as QuickPickResponder[],
  openedUrls: [] as string[],
  commands: new Map<string, (...args: any[]) => any>(),
  workspaceFolders: [] as Array<{ uri: Uri; name: string; index: number }>,
  activeTextEditor: undefined as { document: { uri: Uri; getText(): string } } | undefined,
  statusBarItems: [] as MockStatusBarItem[],

  reset(): void {
    this.config.clear();
    this.configUpdates = [];
    this.clipboard = "";
    this.messages = [];
    this.responses = { info: [], warning: [] };
    this.inputBoxResponses = [];
    this.quickPickResponses = [];
    this.openedUrls = [];
    this.commands.clear();
    this.workspaceFolders = [];
    this.activeTextEditor = undefined;
    this.statusBarItems = [];
  },

  setWorkspace(dir: string): void {
    this.workspaceFolders = [{ uri: Uri.file(dir), name: path.basename(dir), index: 0 }];
  }
};

function handleMessage(level: "info" | "warning", args: any[]): Promise<string | undefined> {
  const message = String(args[0]);
  let rest = args.slice(1);
  let modal = false;
  if (rest[0] && typeof rest[0] === "object" && !(rest[0] instanceof String)) {
    modal = Boolean(rest[0].modal);
    rest = rest.slice(1);
  }
  const items = rest.map((i) => String(i));
  __mock.messages.push({ level, message, items, modal });
  const queue = level === "info" ? __mock.responses.info : __mock.responses.warning;
  const answer = queue.length > 0 ? queue.shift() : undefined;
  return Promise.resolve(answer);
}

export const workspace = {
  get workspaceFolders(): Array<{ uri: Uri; name: string; index: number }> | undefined {
    return __mock.workspaceFolders.length > 0 ? __mock.workspaceFolders : undefined;
  },
  getWorkspaceFolder(uri: Uri): { uri: Uri; name: string; index: number } | undefined {
    return __mock.workspaceFolders.find((folder) => {
      const rel = path.relative(folder.uri.fsPath, uri.fsPath);
      return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
    });
  },
  getConfiguration(section?: string) {
    const full = (key: string) => (section ? `${section}.${key}` : key);
    return {
      get<T>(key: string, defaultValue?: T): T {
        return __mock.config.has(full(key)) ? (__mock.config.get(full(key)) as T) : (defaultValue as T);
      },
      async update(key: string, value: unknown): Promise<void> {
        __mock.config.set(full(key), value);
        __mock.configUpdates.push({ key: full(key), value });
      }
    };
  },
  fs: {
    async readFile(uri: Uri): Promise<Uint8Array> {
      return new Uint8Array(await nodeFs.readFile(uri.fsPath));
    },
    async stat(uri: Uri): Promise<{ type: FileType; size: number; ctime: number; mtime: number }> {
      const s = await nodeFs.stat(uri.fsPath);
      const type = s.isDirectory() ? FileType.Directory : s.isFile() ? FileType.File : FileType.Unknown;
      return { type, size: s.size, ctime: s.ctimeMs, mtime: s.mtimeMs };
    },
    async readDirectory(uri: Uri): Promise<Array<[string, FileType]>> {
      const entries = await nodeFs.readdir(uri.fsPath, { withFileTypes: true });
      return entries.map((e) => [
        e.name,
        e.isSymbolicLink() ? FileType.SymbolicLink : e.isDirectory() ? FileType.Directory : e.isFile() ? FileType.File : FileType.Unknown
      ]);
    }
  }
};

export const window = {
  get activeTextEditor(): { document: { uri: Uri; getText(): string } } | undefined {
    return __mock.activeTextEditor;
  },
  createStatusBarItem(_alignment?: StatusBarAlignment, _priority?: number): MockStatusBarItem {
    const item: MockStatusBarItem = {
      text: "",
      tooltip: "",
      command: "",
      visible: false,
      show() {
        this.visible = true;
      },
      hide() {
        this.visible = false;
      },
      dispose() {
        this.visible = false;
      }
    };
    __mock.statusBarItems.push(item);
    return item;
  },
  showInformationMessage(...args: any[]): Promise<string | undefined> {
    return handleMessage("info", args);
  },
  showWarningMessage(...args: any[]): Promise<string | undefined> {
    return handleMessage("warning", args);
  },
  async showInputBox(options: any): Promise<string | undefined> {
    if (__mock.inputBoxResponses.length === 0) return undefined;
    const responder = __mock.inputBoxResponses.shift();
    if (typeof responder === "function") return responder(options);
    return responder;
  },
  async showQuickPick(items: any[], _options?: any): Promise<any> {
    if (__mock.quickPickResponses.length === 0) return undefined;
    const responder = __mock.quickPickResponses.shift();
    if (typeof responder === "function") return responder(items);
    if (typeof responder === "string") {
      return items.find(
        (item) => item.id === responder || String(item.label ?? "").includes(responder)
      );
    }
    return responder;
  }
};

export const commands = {
  registerCommand(id: string, handler: (...args: any[]) => any): { dispose(): void } {
    __mock.commands.set(id, handler);
    return {
      dispose() {
        __mock.commands.delete(id);
      }
    };
  },
  async executeCommand<T = unknown>(id: string, ...args: any[]): Promise<T> {
    const handler = __mock.commands.get(id);
    if (!handler) throw new Error(`Mock vscode: command not registered: ${id}`);
    return handler(...args);
  }
};

export const env = {
  clipboard: {
    async writeText(text: string): Promise<void> {
      __mock.clipboard = text;
    },
    async readText(): Promise<string> {
      return __mock.clipboard;
    }
  },
  async openExternal(uri: Uri): Promise<boolean> {
    __mock.openedUrls.push(uri.toString());
    return true;
  }
};

export function createMockContext(): any {
  const secrets = new Map<string, string>();
  const globalStateMap = new Map<string, unknown>();
  return {
    subscriptions: [] as Array<{ dispose(): void }>,
    secrets: {
      async get(key: string): Promise<string | undefined> {
        return secrets.get(key);
      },
      async store(key: string, value: string): Promise<void> {
        secrets.set(key, value);
      },
      async delete(key: string): Promise<void> {
        secrets.delete(key);
      }
    },
    globalState: {
      get(key: string, defaultValue?: unknown): unknown {
        return globalStateMap.has(key) ? globalStateMap.get(key) : defaultValue;
      },
      async update(key: string, value: unknown): Promise<void> {
        globalStateMap.set(key, value);
      }
    },
    __secrets: secrets,
    __globalState: globalStateMap
  };
}
