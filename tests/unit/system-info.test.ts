import { describe, expect, test } from "bun:test";
import {
  formatRenderingLabel,
  formatWebGlRenderer,
  parseCpuInfo,
  parseMemTotalGiB,
  parseOsReleasePrettyName,
  parseRenderingInfo,
} from "@/platform/shared/system-info";

describe("system-info parsers", () => {
  test("parses /proc/cpuinfo model and core count", () => {
    const sample = [
      "processor\t: 0",
      "model name\t: Intel(R) Core(TM) i5-7360U CPU @ 2.30GHz",
      "",
      "processor\t: 1",
      "model name\t: Intel(R) Core(TM) i5-7360U CPU @ 2.30GHz",
    ].join("\n");

    expect(parseCpuInfo(sample)).toBe("Intel Core i5-7360U (2 cores)");
  });

  test("parses /proc/meminfo MemTotal into rounded GiB", () => {
    expect(parseMemTotalGiB("MemTotal:       16384000 kB\n")).toBe("16 GiB");
    expect(parseMemTotalGiB("MemTotal:        8123456 kB\n")).toBe("7.7 GiB");
    expect(parseMemTotalGiB("MemAvailable:    4000000 kB\n")).toBeNull();
  });

  test("parses PRETTY_NAME from /etc/os-release", () => {
    const sample = `NAME="Debian GNU/Linux"\nPRETTY_NAME="Debian GNU/Linux trixie/sid"\n`;
    expect(parseOsReleasePrettyName(sample)).toBe("Debian GNU/Linux trixie/sid");
  });

  test("strips ANGLE wrapper noise from WebGL renderer strings", () => {
    expect(
      formatWebGlRenderer(
        "ANGLE (Apple, Apple M2 Pro, OpenGL 4.1)"
      )
    ).toBe("Apple M2 Pro");
  });

  test("classifies hardware and software WebGL renderers", () => {
    const svga = parseRenderingInfo(
      "ANGLE (VMware, Inc., SVGA3D; build: RELEASE; LLVM;, OpenGL 4.3)",
      true
    );
    expect(svga).toEqual({ software: false, renderer: "SVGA3D" });
    expect(formatRenderingLabel(svga, (k) => k)).toBe("Accelerated (SVGA3D)");

    const swift = parseRenderingInfo(
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      true
    );
    expect(swift).toEqual({ software: true, renderer: "SwiftShader" });
    expect(formatRenderingLabel(swift, (k) => k)).toBe("Software (SwiftShader)");

    const llvm = parseRenderingInfo("llvmpipe (LLVM 19.1.7, 256 bits)", true);
    expect(llvm).toEqual({ software: true, renderer: "llvmpipe" });

    expect(parseRenderingInfo(null, false)).toEqual({ software: true });
    expect(formatRenderingLabel({ software: true }, (k) => k)).toBe("Software");
  });
});

