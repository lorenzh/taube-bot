import {
  APP_SCOPES,
  APP_TYPES,
  COMMON_SCOPES,
  DOMAINS,
  LIBRARY_TYPES,
  PLATFORM_IMPORTS,
} from './tag-scheme.mjs';

/** An Nx project as its project.json describes it. */
export interface Project {
  readonly root: string;
  readonly tags: readonly string[];
}

const DIMENSIONS = ['scope', 'type', 'platform'] as const;
type Dimension = (typeof DIMENSIONS)[number];
type ProjectTags = Record<Dimension, string>;
type LibraryType = keyof typeof LIBRARY_TYPES;

const isLibraryType = (type: string): type is LibraryType => Object.hasOwn(LIBRARY_TYPES, type);

/** Values of each dimension, or a problem when a dimension is missing, doubled or unknown. */
function readTags(tags: readonly string[]): ProjectTags | string {
  const values = DIMENSIONS.map((dimension) =>
    tags
      .filter((tag) => tag.startsWith(`${dimension}:`))
      .map((tag) => tag.slice(dimension.length + 1)),
  );
  const [scope, type, platform] = values;
  if (values.some((found) => found.length !== 1) || tags.length !== DIMENSIONS.length) {
    return 'needs exactly one scope:, one type: and one platform: tag';
  }
  return { scope: scope?.[0] ?? '', type: type?.[0] ?? '', platform: platform?.[0] ?? '' };
}

/** Folder rules: `libs/<domain>/<type>`, `libs/shared/<name>`, `libs/platform/<name>`. */
function libraryFolderProblem(root: string, { scope, type }: ProjectTags): string | undefined {
  const [, folderScope, folderName] = root.split('/');
  if (folderScope !== scope) return `scope:${scope} does not match folder libs/${folderScope}`;
  if (scope === 'platform')
    return type === 'platform' ? undefined : 'a platform library has type:platform';
  if (type === 'platform') return 'type:platform belongs to libs/platform';
  if (scope !== 'shared' && folderName !== type)
    return `type:${type} does not match folder ${folderName}`;
  return undefined;
}

function libraryProblem(root: string, tags: ProjectTags): string | undefined {
  const { scope, type, platform } = tags;
  if (!DOMAINS.includes(scope) && !COMMON_SCOPES.includes(scope))
    return `unknown library scope:${scope}`;
  if (!isLibraryType(type)) return `unknown library type:${type}`;
  if (!LIBRARY_TYPES[type].platforms.includes(platform))
    return `type:${type} cannot have platform:${platform}`;
  return libraryFolderProblem(root, tags);
}

function appProblem({ scope, type, platform }: ProjectTags): string | undefined {
  if (!APP_TYPES.includes(type)) return `type:${type} is not an app, e2e or tool type`;
  if (!APP_SCOPES.includes(scope) && !DOMAINS.includes(scope)) return `unknown app scope:${scope}`;
  if (!Object.hasOwn(PLATFORM_IMPORTS, platform)) return `unknown platform:${platform}`;
  return undefined;
}

/** Why the tags of a project break the tag scheme, or undefined when they follow it. */
export function tagProblem({ root, tags }: Project): string | undefined {
  const read = readTags(tags);
  if (typeof read === 'string') return read;
  return root.startsWith('libs/') ? libraryProblem(root, read) : appProblem(read);
}

/** Path alias of a library: `libs/chat/contracts` is `@taube-bot/chat/contracts`. */
export function expectedAlias(root: string): string {
  return `@taube-bot/${root.slice('libs/'.length)}`;
}
