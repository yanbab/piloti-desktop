module Piloti
  class ReleaseInfoGenerator < Jekyll::Generator
    safe true
    priority :high

    def generate(site)
      root = File.expand_path("..", site.source)
      tag = `git -C "#{root}" describe --tags --abbrev=0 2>/dev/null`.strip
      date = tag.empty? ? "" : `git -C "#{root}" log -1 --format=%cs "#{tag}" 2>/dev/null`.strip

      if tag.empty?
        pkg_path = File.join(root, "package.json")
        if File.exist?(pkg_path) && pkg_path =~ /package\.json$/
          require "json"
          ver = JSON.parse(File.read(pkg_path))["version"]
          tag = ver ? "v#{ver}" : ""
        end
      end

      site.data["release"] = {
        "version" => tag,
        "date" => date,
      }
    end
  end
end

