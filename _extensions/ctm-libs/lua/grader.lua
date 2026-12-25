-- Saved results depend on the installed grader. Question and variant identity
-- are checked separately. See docs/store.md for the boundary and review rules.
return function(ctm)
  local sha1 = pandoc.utils.sha1
  local dependencies = {
    ["math-exercise"] = {"ctm-libs", "math-exercise", "ctm-checkers", "ctm-stack/native"},
    ["py-exercise"] = {"ctm-libs", "py-exercise", "ctm-checkers"},
    ["ctm-stack"] = {"ctm-libs", "ctm-stack", "ctm-checkers"},
  }

  -- Include new code and payloads by default, including files with new suffixes.
  -- These directories have no grading logic. Widgets supply the student's
  -- inputs. Their consumers interpret them and compute credit.
  local skip = {
    ["ctm-libs"] = {
      "LICENSES", "feedback", "locales", "ui", "assets.js", "assets.json", "deno.json",
      "ctm-libs.lua", "ctm-libs-end.lua", "read-settings.ts",
      "lua/assets.lua", "lua/csp.lua", "lua/ctm.lua", "lua/deps.lua", "lua/equiv.lua",
      "lua/feedback.lua", "lua/grader.lua", "lua/layout.lua", "lua/locale.lua",
      "lua/matrix.lua", "lua/parsons.lua", "lua/policy.lua", "lua/progress.lua",
      "lua/sections.lua", "lua/settings.lua", "lua/source.lua", "lua/store.lua", "lua/ui.lua",
      "runtime/mathjax-opaque-adaptor.js", "runtime/coi-frame-startup.js", "runtime/coi-serviceworker.js",
    },
    ["math-exercise"] = {"math-store.js", "variants-board.js", "variants-review.py", "option-names.lua"},
    ["py-exercise"] = {"py-exercise-feedback.js", "option-names.lua"},
    ["ctm-checkers"] = {"native-authoring"},
    ["ctm-stack/native"] = {"feedback.js"},
    ["ctm-stack"] = {"stack-board", "native/feedback.js", "print-question.lua", "print-tex.lua", "option-names.lua", "variants-review.py"},
  }
  local function ignored(group, path, name)
    if name:sub(1, 1) == "." or name == "__pycache__" or name:match("%.pyc$") then return true end
    if name == "LICENSE" or name == "NOTICE" or name:match("^COPYING") or name:match("^GPL%-") then return true end
    if name == "_extension.yml" or name == "options.yml" or name == "ctm-bootstrap.lua"
        or name:match("%.css$") or name:match("%.md$") then return true end
    for _, item in ipairs(skip[group] or {}) do
      if path == item then return true end
    end
    return false
  end

  local function read(path)
    local file = assert(io.open(path, "rb"))
    local bytes = assert(file:read("a"))
    file:close()
    return bytes
  end

  -- Some source files also contain presentation code. Only an exact file
  -- reviewed by the package can stand for an earlier grading revision.
  -- Standalone installs and unreviewed local edits use the actual bytes.
  local reviewed
  local function fingerprint(path, bytes)
    if not reviewed then
      local folder = ctm.deps.folder("ctm-assessment")
      local file = folder and io.open(pandoc.path.join({folder, "grading.json"}), "rb")
      reviewed = file and quarto.json.decode(file:read("a")) or {}
      if file then file:close() end
    end
    if path:match("%.m?js$") or path:match("%.cjs$") or path:match("%.lua$") or path:match("%.py$")
        or path:match("%.json$") or path:match("%.mac$") or path:match("%.lisp$") then
      bytes = bytes:gsub("\r\n", "\n")
    end
    local hash, record = sha1(bytes), reviewed[path]
    if record and hash == record.content and record.grading then return record.grading end
    return hash
  end

  local digests, graders = {}, {}
  local function digest(group)
    if digests[group] then return digests[group] end
    local package, subdir = group:match("^([^/]+)/?(.*)$")
    local folder = package == "ctm-libs" and ctm.dir or ctm.deps.folder(package)
    if not folder then return "absent" end
    local parts = {}
    local function walk(base, prefix)
      for _, name in ipairs(pandoc.system.list_directory(base)) do
        local relative = prefix .. name
        if not ignored(group, relative, name) then
          local path = pandoc.path.join({base, name})
          if pcall(pandoc.system.list_directory, path) then
            walk(path, relative .. "/")
          else
            local key = group .. "/" .. relative
            parts[#parts + 1] = key .. "\0" .. fingerprint(key, read(path))
          end
        end
      end
    end
    if subdir ~= "" then
      folder = pandoc.path.join({folder, subdir})
      if not pcall(pandoc.system.list_directory, folder) then return "absent" end
    end
    walk(folder, "")
    table.sort(parts)
    digests[group] = sha1(table.concat(parts, "\0"))
    return digests[group]
  end

  -- The running release used whole installations. Keep its wire values for
  -- exactly the reviewed grading inputs, so results travel in both directions.
  local running = {
    -- ctm-assessment eb3c74d (course) and the reviewed successor of 26b637f.
    ["56038af143ea7a082ff8c347d379bcdd5025261d"] = "a52f890e11243d217f2114720e74ccbd234ad1ca", -- math
    ["57f170d5e29078e24f14a75c6cd75705c1a40b7b"] = "705b176f5cb6cd3ddf7c334a813eb0858c159aab", -- Python
    ["dfe2460c7ed9a0838d83e9c12799679b03c6cea4"] = "bcc6cc55c8ab709c61e644e00c3d53f577dea9bc", -- STACK
    -- December's additive answer spellings (ctm-checkers 0.24.0.dev0).
    -- Keep existing verdicts on upgrade and rollback. New attempts use the
    -- extended syntax. This exception requires the full reviewed installation.
    ["7cd748e6205de28966d2c8ce9779329e04e192be"] = "a52f890e11243d217f2114720e74ccbd234ad1ca", -- math
    ["f2eea3c144fedeccc69822c332eadf2f72c97458"] = "705b176f5cb6cd3ddf7c334a813eb0858c159aab", -- Python
    ["8d9c8e6da8f08f0c5abaadafc551c6ff9db7cf71"] = "bcc6cc55c8ab709c61e644e00c3d53f577dea9bc", -- STACK
  }
  return function(component)
    if not dependencies[component] then return nil end
    if not graders[component] then
      local parts = {component}
      for _, group in ipairs(dependencies[component]) do
        parts[#parts + 1] = group .. ":" .. digest(group)
      end
      local hash = sha1(table.concat(parts, "\n"))
      graders[component] = running[hash] or hash
    end
    return graders[component]
  end
end
