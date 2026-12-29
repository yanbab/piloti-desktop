# The home page sections are README.md's, from "## Install" on, so the two never drift.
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
      start = readme.index(/^## Install/)
      raise "README.md has no '## Install' section" unless start
      body = readme[start..-1]
      body = body.gsub("./docs/ui.html", "ui.html")
                 .gsub("./docs/assets/", "assets/")
                 .gsub(%r{\./docs/([A-Za-z]+\.md)}, "#{REPO}/blob/main/docs/\\1")
      # "**Name** — text" becomes two lines in the Apps cards.
      body = body.gsub(/(\*\*[^*\n]+\*\*) — /, "\\1<br>") if body =~ /^## Apps/
      page.content = page.content + "\n" + body
    end
  end
end
