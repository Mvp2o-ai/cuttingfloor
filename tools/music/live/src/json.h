// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// A small JSON reader for cf-live (std only): objects keep their key order, numbers are doubles
// read with std::from_chars (exact, locale-free). Parsing throws std::runtime_error; it only ever
// runs off the audio thread.
#pragma once

#include <charconv>
#include <cstdio>
#include <cstdint>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace cflive::json
{
struct Value
{
    enum class Type { null, boolean, number, string, array, object };
    Type type = Type::null;
    bool b = false;
    double num = 0;
    std::string str;
    std::vector<Value> arr;
    std::vector<std::pair<std::string, Value>> obj;

    bool isNull() const { return type == Type::null; }
    bool isBool() const { return type == Type::boolean; }
    bool isNumber() const { return type == Type::number; }
    bool isString() const { return type == Type::string; }
    bool isArray() const { return type == Type::array; }
    bool isObject() const { return type == Type::object; }

    const Value* find (std::string_view key) const
    {
        if (type != Type::object) return nullptr;
        for (auto& [k, v] : obj)
            if (k == key) return &v;
        return nullptr;
    }
    bool has (std::string_view key) const { return find (key) != nullptr; }

    /** The member, or null when there is none (as juce::var does). */
    const Value& operator[] (std::string_view key) const
    {
        static const Value none;
        auto* v = find (key);
        return v != nullptr ? *v : none;
    }
    const Value& operator[] (size_t i) const
    {
        static const Value none;
        return type == Type::array && i < arr.size() ? arr[i] : none;
    }
    size_t size() const { return type == Type::array ? arr.size() : type == Type::object ? obj.size() : 0; }

    /** As juce::var's conversions: a number, true as 1, a numeric string as its number. */
    double asNumber() const
    {
        if (type == Type::number) return num;
        if (type == Type::boolean) return b ? 1 : 0;
        if (type == Type::string)
        {
            double d = 0;
            std::from_chars (str.data(), str.data() + str.size(), d);
            return d;
        }
        return 0;
    }
    bool asBool() const { return type == Type::boolean ? b : type == Type::number ? num != 0 : false; }

    /** Text form: strings as they are, numbers in their shortest form. */
    std::string asString() const
    {
        if (type == Type::string) return str;
        if (type == Type::number)
        {
            char buf[64];
            auto r = std::to_chars (buf, buf + sizeof (buf), num);
            return std::string (buf, r.ptr);
        }
        if (type == Type::boolean) return b ? "true" : "false";
        return {};
    }
};

namespace detail
{
struct Parser
{
    std::string_view s;
    size_t i = 0;
    int depth = 0;

    [[noreturn]] void fail (const std::string& what) const
    {
        throw std::runtime_error ("not JSON: " + what + " at offset " + std::to_string (i));
    }

    void ws()
    {
        while (i < s.size() && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r')) ++i;
    }

    bool lit (std::string_view w)
    {
        if (s.substr (i, w.size()) == w) { i += w.size(); return true; }
        return false;
    }

    static void utf8 (std::string& out, uint32_t cp)
    {
        if (cp < 0x80) out += (char) cp;
        else if (cp < 0x800) { out += (char) (0xc0 | (cp >> 6)); out += (char) (0x80 | (cp & 0x3f)); }
        else if (cp < 0x10000) { out += (char) (0xe0 | (cp >> 12)); out += (char) (0x80 | ((cp >> 6) & 0x3f)); out += (char) (0x80 | (cp & 0x3f)); }
        else { out += (char) (0xf0 | (cp >> 18)); out += (char) (0x80 | ((cp >> 12) & 0x3f)); out += (char) (0x80 | ((cp >> 6) & 0x3f)); out += (char) (0x80 | (cp & 0x3f)); }
    }

    uint32_t hex4()
    {
        if (i + 4 > s.size()) fail ("short \\u escape");
        uint32_t v = 0;
        for (int k = 0; k < 4; ++k)
        {
            const char c = s[i++];
            v <<= 4;
            if (c >= '0' && c <= '9') v |= (uint32_t) (c - '0');
            else if (c >= 'a' && c <= 'f') v |= (uint32_t) (c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') v |= (uint32_t) (c - 'A' + 10);
            else fail ("bad \\u escape");
        }
        return v;
    }

    std::string string()
    {
        if (s[i] != '"') fail ("expected a string");
        ++i;
        std::string out;
        while (true)
        {
            if (i >= s.size()) fail ("unterminated string");
            const char c = s[i++];
            if (c == '"') break;
            if ((unsigned char) c < 0x20) fail ("control character in a string");
            if (c != '\\') { out += c; continue; }
            if (i >= s.size()) fail ("unterminated escape");
            const char e = s[i++];
            switch (e)
            {
                case '"': out += '"'; break;
                case '\\': out += '\\'; break;
                case '/': out += '/'; break;
                case 'b': out += '\b'; break;
                case 'f': out += '\f'; break;
                case 'n': out += '\n'; break;
                case 'r': out += '\r'; break;
                case 't': out += '\t'; break;
                case 'u':
                {
                    uint32_t cp = hex4();
                    if (cp >= 0xd800 && cp < 0xdc00 && s.substr (i, 2) == "\\u")
                    {
                        i += 2;
                        const uint32_t lo = hex4();
                        if (lo >= 0xdc00 && lo < 0xe000) cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
                        else fail ("bad surrogate pair");
                    }
                    utf8 (out, cp);
                    break;
                }
                default: fail ("bad escape");
            }
        }
        return out;
    }

    Value value()
    {
        if (++depth > 256) fail ("nested too deeply");
        ws();
        if (i >= s.size()) fail ("unexpected end");
        Value v;
        const char c = s[i];
        if (c == '{')
        {
            v.type = Value::Type::object;
            ++i;
            ws();
            if (i < s.size() && s[i] == '}') { ++i; --depth; return v; }
            while (true)
            {
                ws();
                if (i >= s.size()) fail ("unexpected end");
                auto key = string();
                ws();
                if (i >= s.size() || s[i] != ':') fail ("expected ':'");
                ++i;
                auto member = value();
                bool replaced = false;
                for (auto& [k, existing] : v.obj)
                    if (k == key) { existing = std::move (member); replaced = true; break; }
                if (! replaced) v.obj.emplace_back (std::move (key), std::move (member));
                ws();
                if (i < s.size() && s[i] == ',') { ++i; continue; }
                if (i < s.size() && s[i] == '}') { ++i; break; }
                fail ("expected ',' or '}'");
            }
        }
        else if (c == '[')
        {
            v.type = Value::Type::array;
            ++i;
            ws();
            if (i < s.size() && s[i] == ']') { ++i; --depth; return v; }
            while (true)
            {
                v.arr.push_back (value());
                ws();
                if (i < s.size() && s[i] == ',') { ++i; continue; }
                if (i < s.size() && s[i] == ']') { ++i; break; }
                fail ("expected ',' or ']'");
            }
        }
        else if (c == '"') { v.type = Value::Type::string; v.str = string(); }
        else if (lit ("true")) { v.type = Value::Type::boolean; v.b = true; }
        else if (lit ("false")) { v.type = Value::Type::boolean; v.b = false; }
        else if (lit ("null")) {}
        else
        {
            const char* begin = s.data() + i;
            const char* end = s.data() + s.size();
            // from_chars takes no leading '+'; JSON has none either.
            auto r = std::from_chars (begin, end, v.num);
            if (r.ec != std::errc() || r.ptr == begin) fail ("bad number");
            v.type = Value::Type::number;
            i += (size_t) (r.ptr - begin);
        }
        --depth;
        return v;
    }
};
}

inline Value parse (std::string_view text)
{
    detail::Parser p { text };
    auto v = p.value();
    p.ws();
    if (p.i != text.size()) p.fail ("trailing characters");
    return v;
}

/** Compact JSON text, keys in their order: equal values give equal text. */
inline void dump (const Value& v, std::string& out)
{
    switch (v.type)
    {
        case Value::Type::null: out += "null"; break;
        case Value::Type::boolean: out += v.b ? "true" : "false"; break;
        case Value::Type::number: out += v.asString(); break;
        case Value::Type::string:
            out += '"';
            for (char c : v.str)
            {
                if (c == '"' || c == '\\') { out += '\\'; out += c; }
                else if ((unsigned char) c < 0x20) { char buf[8]; std::snprintf (buf, sizeof (buf), "\\u%04x", (unsigned) c); out += buf; }
                else out += c;
            }
            out += '"';
            break;
        case Value::Type::array:
            out += '[';
            for (size_t k = 0; k < v.arr.size(); ++k) { if (k) out += ','; dump (v.arr[k], out); }
            out += ']';
            break;
        case Value::Type::object:
            out += '{';
            for (size_t k = 0; k < v.obj.size(); ++k)
            {
                if (k) out += ',';
                Value key; key.type = Value::Type::string; key.str = v.obj[k].first;
                dump (key, out);
                out += ':';
                dump (v.obj[k].second, out);
            }
            out += '}';
            break;
    }
}

inline std::string dump (const Value& v) { std::string s; dump (v, s); return s; }
}
