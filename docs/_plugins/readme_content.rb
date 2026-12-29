# The home page sections are README.md's, from "## Apps" on (Install is README-only: the hero has the downloads), so the two never drift.
# Links written for GitHub are turned into links that work on the site.
module Piloti
  class ReadmeContentGenerator < Jekyll::Generator
    safe true
    priority :highest

    REPO = "https://github.com/yanbab/piloti-desktop"

    def generate(site)
      page = site.pages.find { |p| p.name == "index.md" }
      return unless page
      readme = File.read(File.join(File.expand_path("..", site.source), "README.md"), encoding: "UTF-8")
      start = readme.index(/^## Apps/)
      raise "README.md has no '## Apps' section" unless start
      body = readme[start..-1]
      body = body.gsub("./docs/ui.html", "ui.html")
                 .gsub("./docs/assets/", "assets/")
                 .gsub(%r{\./docs/([A-Za-z]+\.md)}, "#{REPO}/blob/main/docs/\\1")
      # "**Name** — text" becomes two lines in the Apps cards.
      apps, rest = body.split(/^## Learn more/, 2)
      apps = apps.gsub(/(\*\*[^*\n]+\*\*) — /, "\\1<br>")
      body = apps + "## Learn more" + rest.to_s
      page.content = page.content + "\n" + body
    end
  end
end
