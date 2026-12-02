import { describe, expect, it } from "vitest";
import { downloadSection, stableAssetName, withDownloadSection } from "./downloads.mjs";

describe("stableAssetName", () => {
  it("maps each installer tauri-action builds to a fixed name", () => {
    expect(stableAssetName("my-app", "mac", "My App_1.2.40_universal.dmg")).toBe("my-app-mac.dmg");
    expect(stableAssetName("my-app", "windows-x64", "My App_1.2.40_x64-setup.exe")).toBe(
      "my-app-windows-x64-setup.exe",
    );
    expect(stableAssetName("my-app", "windows-x86", "My App_1.2.40_x86-setup.exe")).toBe(
      "my-app-windows-x86-setup.exe",
    );
    expect(stableAssetName("my-app", "linux", "My App_1.2.40_amd64.AppImage")).toBe("my-app-linux.AppImage");
    expect(stableAssetName("my-app", "linux", "My App_1.2.40_amd64.deb")).toBe("my-app-linux.deb");
  });

  it("skips updater-only files", () => {
    expect(stableAssetName("my-app", "mac", "My App.app.tar.gz")).toBeNull();
    expect(stableAssetName("my-app", "windows-x64", "My App_1.2.40_x64-setup.exe.sig")).toBeNull();
    expect(stableAssetName("my-app", "linux", "My App_1.2.40_amd64.AppImage.sig")).toBeNull();
  });
});

describe("download section", () => {
  const section = downloadSection({ slug: "my-app", product: "My App", releaseRepo: "dann-new/my-app-releases" });

  it("links every file the release uploads", () => {
    for (const label of ["mac", "windows-x64", "windows-x86", "linux"]) {
      const ext = { mac: "x.dmg", "windows-x64": "x-setup.exe", "windows-x86": "x-setup.exe", linux: "x.AppImage" }[label];
      const file = stableAssetName("my-app", label, ext);
      expect(section).toContain(`https://github.com/dann-new/my-app-releases/releases/latest/download/${file}`);
    }
    expect(section).toContain("my-app-linux.deb");
  });

  it("replaces an existing section instead of adding a second one", () => {
    const once = withDownloadSection("# My App\n\nIntro.\n", section);
    const twice = withDownloadSection(once, section);
    expect(twice).toBe(once);
    expect(once.startsWith("# My App\n\n<!-- download:start -->")).toBe(true);
    expect(once).toContain("Intro.");
  });
});
