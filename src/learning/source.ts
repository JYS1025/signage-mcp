import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

// The chat app opens Chat alone. No path, library or flag forwarded by the model can select a different collection.
export function sourceLayout(checkout: string) {
  const base = realpathSync(checkout);
  const app = join(dirname(base), "SignageMCP");
  const marker = ".signage-source";
  const id = createHash("sha256").update(base.normalize("NFC")).digest("hex") + "\n";
  return { base, app, marker, id, model: join(base, ".work", "vision-v1") };
}

export function connectedSource(checkout: string) {
  const layout = sourceLayout(checkout);
  const { app, marker, id } = layout;
  const owned = join(app, marker);
  const folder = (dir: string) => lstatSync(dir, { throwIfNoEntry: false })?.isDirectory();
  const file = folder(app) && lstatSync(owned, { throwIfNoEntry: false });
  if (
    !file ||
    !file.isFile() ||
    file.nlink !== 1 ||
    file.size !== id.length ||
    readFileSync(owned, "utf8") !== id ||
    !folder(join(app, "Chat")) ||
    !folder(join(app, "References"))
  )
    throw Error("이 저장소와 연결된 SignageMCP 폴더를 확인하세요. 기존 설치와 자료는 그대로 두세요.");
  return layout;
}
