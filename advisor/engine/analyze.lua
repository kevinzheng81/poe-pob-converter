-- POB Upgrade Advisor engine
-- 在 Path of Building 的 src 目錄下執行：
--   luajit analyze.lua <request.json> <result.json>
-- request.json: { "xml": "<PathOfBuilding>...", "scan": {...}, "candidates": [...] }
-- 所有數字都是 POB 自己的計算結果（getMiscCalculator），不是估算。

local reqPath, outPath = arg[1], arg[2]
local engineDir = (arg[0]:match("^(.*)[/\\]") or ".")

dofile("HeadlessWrapper.lua")
local json = require("dkjson")

local function readFile(p) local f = assert(io.open(p, "rb")); local s = f:read("*a"); f:close(); return s end
local function writeFile(p, s) local f = assert(io.open(p, "wb")); f:write(s); f:close() end

local req = json.decode(readFile(reqPath))
loadBuildFromXML(req.xml, "advisor")
if not build or not build.calcsTab or not build.calcsTab.mainOutput then
	writeFile(outPath, json.encode({ error = "POB 無法載入此 build" }))
	os.exit(1)
end

local scan = req.scan or {}
local data = build.data
local spec = build.spec
local t_insert = table.insert
local clock = os.clock
local t0 = clock()

---------------------------------------------------------------------------
-- 指標
---------------------------------------------------------------------------
local STAT_KEYS = {
	"FullDPS", "CombinedDPS", "TotalDPS", "TotalDotDPS", "AverageHit", "Speed", "CritChance", "HitChance",
	"Life", "EnergyShield", "Mana", "Ward", "TotalEHP", "Armour", "Evasion",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"SpellSuppressionChance", "EffectiveBlockChance", "EffectiveSpellBlockChance",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	"LifeRegenRecovery", "ManaUnreserved", "LifeUnreserved",
	"Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
}

local useFullDPS = false
local function dpsOf(o)
	if useFullDPS and (o.FullDPS or 0) > 0 then return o.FullDPS end
	return o.CombinedDPS or o.TotalDPS or 0
end
local function pick(o)
	local r = {}
	for _, k in ipairs(STAT_KEYS) do
		if type(o[k]) == "number" then r[k] = o[k] end
	end
	r.DPS = dpsOf(o)
	-- 屬性需求是否滿足
	r.AttrShort = math.max(0, (o.ReqStr or 0) - (o.Str or 0)) + math.max(0, (o.ReqDex or 0) - (o.Dex or 0)) + math.max(0, (o.ReqInt or 0) - (o.Int or 0))
	return r
end

local calcFunc, calcBase
local function refreshCalculator()
	build.buildFlag = true
	runCallback("OnFrame")
	calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
end
refreshCalculator()
useFullDPS = (calcBase.FullDPS or 0) > 0

local base = pick(calcBase)

local function pct(new, old)
	if not old or old == 0 then return (new and new ~= 0) and 100 or 0 end
	return (new - old) / math.abs(old) * 100
end
local function diff(newO)
	local n = pick(newO)
	return {
		dps = n.DPS, dpsPct = pct(n.DPS, base.DPS),
		ehp = n.TotalEHP or 0, ehpPct = pct(n.TotalEHP or 0, base.TotalEHP or 0),
		life = n.Life or 0, lifeDelta = (n.Life or 0) - (base.Life or 0),
		es = n.EnergyShield or 0, esDelta = (n.EnergyShield or 0) - (base.EnergyShield or 0),
		res = { n.FireResist, n.ColdResist, n.LightningResist, n.ChaosResist },
		attrShort = n.AttrShort,
		physMaxHitPct = pct(n.PhysicalMaximumHitTaken or 0, base.PhysicalMaximumHitTaken or 0),
	}
end

---------------------------------------------------------------------------
-- Build 摘要（給 AI 看）
---------------------------------------------------------------------------
local function gemLine(g)
	local name = (g.gemData and g.gemData.name) or g.nameSpec or "?"
	return string.format("%s %d/%d%s", name, g.level or 0, g.quality or 0, g.enabled == false and " (停用)" or "")
end

local function summary()
	local s = {
		className = spec.curClassName, ascendancy = spec.curAscendClassName,
		level = build.characterLevel, treeVersion = spec.treeVersion,
		mainSocketGroup = build.mainSocketGroup, usesFullDPS = useFullDPS,
		bandit = build.bandit, pantheon = { build.pantheonMajorGod, build.pantheonMinorGod },
		socketGroups = {}, items = {}, keystones = {}, notables = {}, masteries = {},
		pointsUsed = 0, skillDPS = {},
	}
	for i, grp in ipairs(build.skillsTab.socketGroupList) do
		local gems = {}
		for _, g in ipairs(grp.gemList) do t_insert(gems, gemLine(g)) end
		t_insert(s.socketGroups, { index = i, label = grp.label, slot = grp.slot, enabled = grp.enabled ~= false,
			includeInFullDPS = grp.includeInFullDPS, gems = gems, isMain = (i == build.mainSocketGroup) })
	end
	for slotName, slot in pairs(build.itemsTab.slots) do
		local item = build.itemsTab.items[slot.selItemId]
		if item and not slot.nodeId then
			s.items[slotName] = item:BuildRaw()
		elseif item and slot.nodeId and spec.allocNodes[slot.nodeId] then
			s.items[slotName] = item:BuildRaw()
		end
	end
	for id, node in pairs(spec.allocNodes) do
		if not node.ascendancyName then
			s.pointsUsed = s.pointsUsed + ((node.type == "ClassStart" or node.type == "AscendClassStart") and 0 or 1)
		end
		if node.type == "Keystone" then t_insert(s.keystones, node.dn or node.name)
		elseif node.type == "Notable" then t_insert(s.notables, (node.ascendancyName and ("[" .. node.ascendancyName .. "] ") or "") .. (node.dn or node.name))
		elseif node.type == "Mastery" and spec.masterySelections[id] then
			local eff = data and spec.tree.masteryEffects and spec.tree.masteryEffects[spec.masterySelections[id]]
			t_insert(s.masteries, (node.dn or node.name) .. ": " .. (eff and table.concat(eff.sd, " / ") or "?"))
		end
	end
	if calcBase.SkillDPS then
		for _, sk in ipairs(calcBase.SkillDPS) do
			t_insert(s.skillDPS, { name = sk.name, dps = sk.dps, count = sk.count, source = sk.source })
		end
	end
	-- 有開的 config（敵人狀態等會大幅影響數字）
	local cfg = {}
	for k, v in pairs(build.configTab.input or {}) do
		if type(v) ~= "table" then cfg[k] = v end
	end
	s.config = cfg
	return s
end

---------------------------------------------------------------------------
-- 候選修改的套用
---------------------------------------------------------------------------
local function findNode(name, wantAlloc)
	local lname = name:lower()
	local best
	for _, node in pairs(spec.nodes) do
		local nn = (node.dn or node.name or ""):lower()
		if nn == lname and (wantAlloc == nil or (node.alloc and true or false) == wantAlloc) then
			if wantAlloc == false then
				if node.path and (not best or (node.pathDist or 999) < (best.pathDist or 999)) then best = node end
			else
				best = node; break
			end
		end
	end
	return best
end

local function pathSet(node)
	local set, n = {}, 0
	for _, p in ipairs(node.path or {}) do set[p] = true; n = n + 1 end
	return set, n
end

local function removeSet(node)
	local set, n = {}, 0
	for _, d in ipairs(node.depends or { node }) do
		if d.alloc and d.type ~= "ClassStart" and d.type ~= "AscendClassStart" then set[d] = true; n = n + 1 end
	end
	return set, n
end

local function findGemByName(name)
	local lname = name:lower():gsub("%s+support$", "")
	for id, g in pairs(data.gems) do
		local gn = g.name:lower():gsub("%s+support$", "")
		if gn == lname then return id, g end
	end
end

local function withSocketGroupChange(groupIdx, mutate)
	local grp = build.skillsTab.socketGroupList[groupIdx]
	if not grp then return nil, "找不到寶石組 " .. tostring(groupIdx) end
	local saved = {}
	for i, g in ipairs(grp.gemList) do saved[i] = copyTable(g, true) end
	local ok, err = pcall(mutate, grp)
	local out
	if ok then
		build.skillsTab:ProcessSocketGroup(grp)
		out = calcFunc({}, useFullDPS)
	end
	-- 還原
	grp.gemList = {}
	for i, g in ipairs(saved) do grp.gemList[i] = g end
	build.skillsTab:ProcessSocketGroup(grp)
	if not ok then return nil, tostring(err) end
	return out
end

local function newGemInstance(gemId, gemData, level, quality)
	return { nameSpec = gemData.name, gemId = gemId, skillId = gemData.grantedEffectId, level = level or gemData.defaultLevel or 20,
		quality = quality or 20, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
end

local function withCustomMods(text, fn)
	local cs = build.configTab.configSets[build.configTab.activeConfigSetId]
	local list = cs.customModsList
	t_insert(list, { title = "advisor", enabled = true, text = text })
	build.configTab:BuildModList()
	local out = fn()
	table.remove(list)
	build.configTab:BuildModList()
	return out
end

-- 回傳 output 或 nil, err
local function evaluate(c)
	local t = c.type
	if t == "tree_add" then
		local node = findNode(c.node, false)
		if not node then return nil, "找不到可點的天賦：" .. tostring(c.node) end
		local set, n = pathSet(node)
		return calcFunc({ addNodes = set }, useFullDPS), nil, { points = n }
	elseif t == "tree_remove" then
		local node = findNode(c.node, true)
		if not node then return nil, "找不到已點的天賦：" .. tostring(c.node) end
		local set, n = removeSet(node)
		return calcFunc({ removeNodes = set }, useFullDPS), nil, { points = -n }
	elseif t == "tree_swap" then
		local rem = findNode(c.remove, true)
		local add = findNode(c.add, false)
		if not rem or not add then return nil, "天賦名稱不符" end
		local rset, rn = removeSet(rem)
		local aset, an = pathSet(add)
		return calcFunc({ removeNodes = rset, addNodes = aset }, useFullDPS), nil, { points = an - rn }
	elseif t == "custom_mod" then
		local out = withCustomMods(c.text, function() return calcFunc({}, useFullDPS) end)
		return out
	elseif t == "item" then
		local item = new("Item"):Item(c.text)
		if not item or not item.base then return nil, "POB 無法解析這件裝備" end
		-- 傳奇只給名稱時，用 POB 內建傳奇資料庫補完整詞綴
		if item.rarity == "UNIQUE" and #(item.explicitModLines or {}) == 0 then
			local lt = (item.title or ""):lower()
			for _, u in pairs(main.uniqueDB.list) do
				if (u.title or ""):lower() == lt then
					item = new("Item"):Item(u.raw)
					break
				end
			end
		end
		item:NormaliseQuality()
		item:BuildModList()
		local slot = c.slot
		return calcFunc({ repSlotName = slot, repItem = item }, useFullDPS)
	elseif t == "gem_swap" then
		local newId, newGem = findGemByName(c.new)
		if not newId then return nil, "找不到寶石：" .. tostring(c.new) end
		return withSocketGroupChange(c.group or build.mainSocketGroup, function(grp)
			local idx
			for i, g in ipairs(grp.gemList) do
				local gn = (g.gemData and g.gemData.name or g.nameSpec or ""):lower():gsub("%s+support$", "")
				if gn == c.old:lower():gsub("%s+support$", "") then idx = i break end
			end
			if not idx then error("寶石組內沒有 " .. c.old) end
			local old = grp.gemList[idx]
			grp.gemList[idx] = newGemInstance(newId, newGem, c.level or old.level, c.quality or old.quality)
		end)
	elseif t == "gem_add" then
		local newId, newGem = findGemByName(c.new)
		if not newId then return nil, "找不到寶石：" .. tostring(c.new) end
		return withSocketGroupChange(c.group or build.mainSocketGroup, function(grp)
			t_insert(grp.gemList, newGemInstance(newId, newGem, c.level, c.quality))
		end)
	elseif t == "gem_level" then
		return withSocketGroupChange(c.group or build.mainSocketGroup, function(grp)
			for _, g in ipairs(grp.gemList) do
				local gn = (g.gemData and g.gemData.name or g.nameSpec or ""):lower()
				if c.gem == nil or gn == c.gem:lower() then
					if c.level then g.level = c.level end
					if c.quality then g.quality = c.quality end
				end
			end
		end)
	end
	return nil, "未知的候選類型：" .. tostring(t)
end

local function runCandidate(c)
	local ok, out, err, extra = pcall(evaluate, c)
	local r = { candidate = c }
	if not ok then r.error = tostring(out)
	elseif not out then r.error = err
	else
		r.result = diff(out)
		if c.detail then r.full = pick(out) end
		if extra then for k, v in pairs(extra) do r.result[k] = v end end
	end
	return r
end

---------------------------------------------------------------------------
-- 自動掃描
---------------------------------------------------------------------------
local function scanTree(maxDist, topN)
	local adds, removes = {}, {}
	for _, node in pairs(spec.nodes) do
		if not node.alloc and node.path and (node.type == "Notable" or node.type == "Keystone")
			and not node.ascendancyName and (node.pathDist or 99) <= maxDist and not node.isProxy then
			local set, n = pathSet(node)
			local ok, out = pcall(calcFunc, { addNodes = set }, useFullDPS)
			if ok and out then
				local d = diff(out); d.points = n
				t_insert(adds, { node = node.dn or node.name, type = node.type, stats = table.concat(node.sd or {}, " / "), result = d })
			end
		end
	end
	for _, node in pairs(spec.allocNodes) do
		if (node.type == "Notable" or node.type == "Keystone") and not node.ascendancyName then
			local set, n = removeSet(node)
			local ok, out = pcall(calcFunc, { removeNodes = set }, useFullDPS)
			if ok and out then
				local d = diff(out); d.points = -n
				t_insert(removes, { node = node.dn or node.name, type = node.type, stats = table.concat(node.sd or {}, " / "), result = d })
			end
		end
	end
	local function score(e) local p = math.max(1, math.abs(e.result.points)); return (e.result.dpsPct + 0.5 * e.result.ehpPct) / p end
	table.sort(adds, function(a, b) return score(a) > score(b) end)
	local addsDef = {}
	for i, e in ipairs(adds) do addsDef[i] = e end
	table.sort(addsDef, function(a, b) return a.result.ehpPct / math.max(1, a.result.points) > b.result.ehpPct / math.max(1, b.result.points) end)
	-- 移除後損失最少 = 最值得洗掉
	table.sort(removes, function(a, b) return (a.result.dpsPct + 0.5 * a.result.ehpPct) > (b.result.dpsPct + 0.5 * b.result.ehpPct) end)
	local function head(t, n) local r = {} for i = 1, math.min(n, #t) do r[i] = t[i] end return r end
	return { bestOverall = head(adds, topN), bestDefence = head(addsDef, topN), cheapestToRemove = head(removes, topN), scanned = #adds }
end

local function scanSupports(topN, groupIdx)
	groupIdx = groupIdx or build.mainSocketGroup
	local grp = build.skillsTab.socketGroupList[groupIdx]
	if not grp then return {} end
	-- 主技能（非輔助）的 skillTypes，用來過濾可用的輔助
	local activeEffect
	for _, sk in ipairs(grp.displaySkillList or {}) do activeEffect = activeEffect or sk.activeEffect end
	local results = {}
	local existing = {}
	for _, g in ipairs(grp.gemList) do if g.gemData then existing[g.gemData.name] = true end end
	-- 可替換的輔助位置
	local supportSlots = {}
	for i, g in ipairs(grp.gemList) do
		if g.gemData and g.gemData.grantedEffect and g.gemData.grantedEffect.support and g.enabled ~= false then
			t_insert(supportSlots, { idx = i, name = g.gemData.name, level = g.level, quality = g.quality })
		end
	end
	if #supportSlots == 0 then return {} end
	-- 先找每個「未使用輔助」加在組上的增益，只取前 N 個再做替換測試（節省時間）
	local addGain = {}
	for id, gem in pairs(data.gems) do
		local ge = gem.grantedEffect
		if ge and ge.support and not existing[gem.name] and not ge.plusVersionOf
			and not (gem.tags and gem.tags.trigger) and not gem.name:match("^Cast ") then
			do
				local out = withSocketGroupChange(groupIdx, function(g2)
					t_insert(g2.gemList, newGemInstance(id, gem, gem.defaultLevel and math.min(20, gem.naturalMaxLevel or 20) or 20, 20))
				end)
				if out then
					local d = diff(out)
					if d.dpsPct > 0.5 then t_insert(addGain, { id = id, gem = gem, d = d }) end
				end
			end
		end
	end
	table.sort(addGain, function(a, b) return a.d.dpsPct > b.d.dpsPct end)
	local tryList = {}
	for i = 1, math.min(12, #addGain) do tryList[i] = addGain[i] end
	for _, slot in ipairs(supportSlots) do
		for _, cand in ipairs(tryList) do
			local out = withSocketGroupChange(groupIdx, function(g2)
				g2.gemList[slot.idx] = newGemInstance(cand.id, cand.gem, math.min(20, cand.gem.naturalMaxLevel or 20), 20)
			end)
			if out then
				local d = diff(out)
				if d.dpsPct > 0 then
					t_insert(results, { replace = slot.name, with = cand.gem.name, result = d })
				end
			end
		end
	end
	table.sort(results, function(a, b) return a.result.dpsPct > b.result.dpsPct end)
	local top = {}
	for i = 1, math.min(topN, #results) do top[i] = results[i] end
	-- 也回報每個現有輔助的貢獻（拔掉後掉多少）
	local contrib = {}
	for _, slot in ipairs(supportSlots) do
		local out = withSocketGroupChange(groupIdx, function(g2) g2.gemList[slot.idx].enabled = false end)
		if out then t_insert(contrib, { gem = slot.name, removedDpsPct = diff(out).dpsPct }) end
	end
	local label = {}
	for _, g in ipairs(grp.gemList) do
		if g.gemData and not (g.gemData.grantedEffect and g.gemData.grantedEffect.support) then t_insert(label, g.gemData.name) end
	end
	return { group = groupIdx, skills = table.concat(label, ", "), bestSwaps = top, currentSupportValue = contrib }
end

-- 常見詞綴的邊際價值（用 config 自訂詞綴加上，POB 實算）
local STAT_PROBES = {
	{ id = "life", text = "+50 to maximum Life" },
	{ id = "pctLife", text = "10% increased maximum Life" },
	{ id = "es", text = "+50 to maximum Energy Shield" },
	{ id = "res", text = "+30% to all Elemental Resistances" },
	{ id = "chaosRes", text = "+30% to Chaos Resistance" },
	{ id = "incDmg", text = "30% increased Damage" },
	{ id = "more10", text = "10% more Damage" },
	{ id = "atkSpd", text = "10% increased Attack Speed" },
	{ id = "castSpd", text = "10% increased Cast Speed" },
	{ id = "critChance", text = "50% increased Critical Strike Chance" },
	{ id = "critMulti", text = "+30% to Global Critical Strike Multiplier" },
	{ id = "gemLvl", text = "+1 to Level of all Skill Gems" },
	{ id = "penAll", text = "Damage Penetrates 10% Elemental Resistances" },
	{ id = "suppress", text = "+20% chance to Suppress Spell Damage" },
	{ id = "armour", text = "+1000 to Armour" },
	{ id = "evasion", text = "+1000 to Evasion Rating" },
	{ id = "minionDmg", text = "Minions deal 30% increased Damage" },
	{ id = "minionLvl", text = "+1 to Level of all Minion Skill Gems" },
	{ id = "minionAtk", text = "Minions have 10% increased Attack Speed" },
	{ id = "minionCast", text = "Minions have 10% increased Cast Speed" },
	{ id = "minionCrit", text = "Minions have +30% to Critical Strike Multiplier" },
	{ id = "maxRes", text = "+1% to all maximum Elemental Resistances" },
}
local function scanStats()
	local r = {}
	for _, p in ipairs(STAT_PROBES) do
		local out = withCustomMods(p.text, function() return calcFunc({}, useFullDPS) end)
		if out then t_insert(r, { mod = p.text, result = diff(out) }) end
	end
	return r
end

---------------------------------------------------------------------------
local result = { engine = "PathOfBuilding " .. (launch.versionNumber or "?"), baseline = base, summary = summary() }

if scan.tree ~= false then
	local ok, r = pcall(scanTree, scan.treeMaxDist or 6, scan.topN or 12)
	result.treeScan = ok and r or { error = tostring(r) }
end
if scan.supports ~= false then
	-- 主技能組，加上其他算進 Full DPS 且有輔助寶石的組
	local groups = { build.mainSocketGroup }
	if useFullDPS then
		for i, grp in ipairs(build.skillsTab.socketGroupList) do
			local hasSupport = false
			for _, g in ipairs(grp.gemList) do
				if g.gemData and g.gemData.grantedEffect and g.gemData.grantedEffect.support then hasSupport = true end
			end
			if i ~= build.mainSocketGroup and grp.enabled ~= false and grp.includeInFullDPS and hasSupport then t_insert(groups, i) end
		end
	end
	result.supportScans = {}
	for _, gi in ipairs(groups) do
		local ok, r = pcall(scanSupports, scan.topN or 12, gi)
		t_insert(result.supportScans, ok and r or { group = gi, error = tostring(r) })
	end
end
if scan.stats ~= false then
	local ok, r = pcall(scanStats)
	result.statScan = ok and r or { error = tostring(r) }
end
if req.candidates then
	result.candidates = {}
	for _, c in ipairs(req.candidates) do t_insert(result.candidates, runCandidate(c)) end
end
result.seconds = clock() - t0
writeFile(outPath, json.encode(result, { indent = true }))
