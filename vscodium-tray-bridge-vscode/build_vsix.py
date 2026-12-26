#!/usr/bin/env python3
"""Build vscodium-tray-bridge-<version>.vsix from package.json + extension.js.

Same layout as a VSIX produced by @vscode/vsce for a tiny plain-JS extension.
"""
import json
import os
import zipfile

BASE = os.path.dirname(os.path.abspath(__file__))


def main():
    pkg = json.load(open(os.path.join(BASE, "package.json"), encoding="utf-8"))
    version = pkg["version"]
    name = pkg["name"]
    publisher = pkg["publisher"]
    display = pkg.get("displayName", name)
    description = pkg.get("description", "")
    engine = pkg.get("engines", {}).get("vscode", "^1.85.0")

    manifest = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{name}" Version="{version}" Publisher="{publisher}" />
    <DisplayName>{display}</DisplayName>
    <Description xml:space="preserve">{description}</Description>
    <Tags></Tags>
    <Categories>Other</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{engine}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
    </Properties>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
  </Assets>
</PackageManifest>
"""
    content_types = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension=".js" ContentType="application/javascript"/>'
        '<Default Extension=".json" ContentType="application/json"/>'
        '<Default Extension=".md" ContentType="text/markdown"/>'
        '<Default Extension=".svg" ContentType="image/svg+xml"/>'
        '<Default Extension=".vsixmanifest" ContentType="text/xml"/>'
        "</Types>"
    )

    out = os.path.join(BASE, f"{name}-{version}.vsix")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("extension.vsixmanifest", manifest)
        z.writestr("[Content_Types].xml", content_types)
        z.writestr("extension/", "")
        for fname in ("package.json", "extension.js", "README.md"):
            z.write(os.path.join(BASE, fname), "extension/" + fname)
    print(f"built {out} ({os.path.getsize(out)} bytes)")
    return out


if __name__ == "__main__":
    main()
