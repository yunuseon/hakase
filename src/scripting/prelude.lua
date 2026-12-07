local yield, create, resume, status = coroutine.yield, coroutine.create, coroutine.resume, coroutine.status
local sethook = debug.sethook
local source, commands, budget, sample = __source, __commands, __budget, __sample
local spent = 0

local function ask(request)
    local answer = yield(request)
    spent = 0
    return answer
end

local function word(value)
    if value == true then return 'on' end
    if value == false then return 'off' end
    local text = tostring(value)
    if not text:find('[%s"\']') then return text end
    if not text:find('"') then return '"' .. text .. '"' end
    return "'" .. text .. "'"
end

local function line(name, ...)
    local words = { name }
    for index = 1, select('#', ...) do
        words[#words + 1] = word((select(index, ...)))
    end
    return table.concat(words, ' ')
end

local env = {
    assert = assert, error = error, ipairs = ipairs, pairs = pairs, next = next,
    pcall = pcall, select = select, tonumber = tonumber, tostring = tostring,
    type = type, unpack = table.unpack, rawequal = rawequal, rawget = rawget,
    rawlen = rawlen, rawset = rawset, setmetatable = setmetatable,
    getmetatable = getmetatable, xpcall = xpcall,
    math = math, string = string, table = table, utf8 = utf8,
}
env.string.dump = nil

function env.cmd(text)
    local reply = ask({ kind = 'say', line = text })
    if reply.ok then return reply.text end
    return nil, reply.text
end

for _, name in ipairs(commands) do
    env[name] = function(...) return env.cmd(line(name, ...)) end
end

local function dotted(name, target, part, ...)
    local words = { name .. ' ' .. word(target) .. '.' .. word(part) }
    for index = 1, select('#', ...) do
        words[#words + 1] = word((select(index, ...)))
    end
    return env.cmd(table.concat(words, ' '))
end

function env.set(target, setting, ...)
    if select('#', ...) == 0 then return env.cmd(line('set', target, setting)) end
    return dotted('set', target, setting, ...)
end

function env.link(state, input, ...)
    if select('#', ...) == 0 then return env.cmd(line('link', state, input)) end
    return dotted('link', state, input, ...)
end

function env.windows(program)
    return ask({ kind = 'windows', program = program })
end

function env.states(program)
    return ask({ kind = 'states', program = program })
end

function env.open(program, options)
    local name = type(options) == 'table' and options.as or nil
    local reply, refusal = env.cmd(name and line('open', program, 'as', name) or line('open', program))
    if reply == nil then return nil, refusal end
    if name then return name end
    local open = env.windows(program)
    return open[#open] and open[#open].name
end

function env.print(...)
    local parts = {}
    for index = 1, select('#', ...) do parts[index] = tostring((select(index, ...))) end
    ask({ kind = 'print', text = table.concat(parts, '  ') })
end

function env.wait(seconds)
    ask({ kind = 'wait', seconds = tonumber(seconds) or 0 })
end

function env.sync(time)
    return ask({ kind = 'sync', time = tostring(time) })
end

function env.when(target, condition, within)
    return ask({
        kind = 'when',
        target = tostring(target),
        condition = tostring(condition),
        within = type(within) == 'number' and within or nil,
    })
end

env._G = env

local function sampled()
    local level = env.level
    if type(level) ~= 'function' then error('this script defines no level(t, inputs)', 0) end
    local values = {}
    for index = 0, sample.count - 1 do
        local inputs = {}
        for name, column in pairs(sample.inputs) do inputs[name] = column[index + 1] end
        local value = level(index / sample.count, inputs)
        if value == true then value = 1 elseif value == false then value = 0 end
        value = tonumber(value)
        if value == nil or value ~= value or value == math.huge or value == -math.huge then
            error('level(' .. index / sample.count .. ') gave no number', 0)
        end
        values[index + 1] = value
    end
    return values
end

local chunk, problem = load(source, '=script', 't', env)
local thread = create(function()
    if chunk == nil then error(problem, 0) end
    if sample then
        math.randomseed(1)
        chunk()
        return sampled()
    end
    env.cmd('cd ..')
    chunk()
end)

sethook(thread, function()
    spent = spent + 1
    if spent > budget then error('ran too long without asking hakase for anything', 2) end
end, '', 1000000)

function __step(answer)
    local ok, request = resume(thread, answer)
    if not ok then return { kind = 'error', message = tostring(request) } end
    if status(thread) == 'dead' and sample then return { kind = 'levels', values = request } end
    if status(thread) == 'dead' then return { kind = 'done' } end
    return { kind = 'ask', ask = request }
end

io, os, package, require, load, loadfile, dofile, debug, coroutine = nil, nil, nil, nil, nil, nil, nil, nil, nil
__source, __commands, __budget, __sample = nil, nil, nil, nil
