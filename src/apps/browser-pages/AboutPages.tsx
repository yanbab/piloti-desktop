import { BrowserPageFrame, BrowserPageList, BrowserPageNote, BrowserPageRow } from "@/ui/components/elements/browser-page";
import { PILOTI_VERSION } from "@/core/util/version";
import { _ } from "@/core/util/i18n";

/** The engine's version, from its user agent (`Chrome/127.0.0.0`). */
const engineVersion = (): string => /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? "";

export function VersionPage() {
  return (
    <BrowserPageFrame title={_("About Piloti")}>
      <BrowserPageList>
        <BrowserPageRow title={_("Piloti Desktop")} subtitle={PILOTI_VERSION} />
        {engineVersion() && <BrowserPageRow title={_("Web engine (Chromium)")} subtitle={engineVersion()} />}
        <BrowserPageRow title={_("User agent")} subtitle={navigator.userAgent} />
        <BrowserPageRow title={_("Language")} subtitle={navigator.language} />
      </BrowserPageList>
    </BrowserPageFrame>
  );
}

const MIT = `Copyright 2026 Piloti Desktop Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

export function LicensePage() {
  return (
    <BrowserPageFrame title={_("License")}>
      <BrowserPageNote>{_("Piloti Desktop is free software under the MIT license.")}</BrowserPageNote>
      <BrowserPageNote pre>{MIT}</BrowserPageNote>
    </BrowserPageFrame>
  );
}
