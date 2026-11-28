/**
 * Convert a Windows PE executable into a C source representation.
 *
 * This is not a decompiler: it reconstructs the PE structure (headers, sections,
 * imports and printable strings) as compilable C declarations and comments.
 */

const MACHINE_NAMES = {
    0x014c: 'x86 (32-bit)',
    0x8664: 'x86-64',
    0x01c0: 'ARM',
    0x01c4: 'ARMv7',
    0xaa64: 'ARM64'
};

const MAX_SECTION_BYTES = 16384;
const MAX_SECTION_COUNT = 32;
const MAX_IMPORT_COUNT = 256;
const MAX_STRING_COUNT = 200;

const readAscii = (bytes, offset, maxLength) => {
    let result = '';
    for (let i = 0; i < maxLength; i++) {
        const offsetInFile = offset + i;
        if (offsetInFile < 0 || offsetInFile >= bytes.length) break;
        const code = bytes[offsetInFile];
        if (code === 0) break;
        if (code < 0x20 || code > 0x7e) return '';
        result += String.fromCharCode(code);
    }
    return result;
};

const escapeCString = text => text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');

const sanitizeIdentifier = text => {
    const cleaned = text.replace(/[^A-Za-z0-9_]/g, '_');
    return /^[0-9]/.test(cleaned) ? `section_${cleaned}` : cleaned;
};

const formatBytes = (bytes, start, length) => {
    const lines = [];
    for (let i = 0; i < length; i += 12) {
        const chunk = [];
        for (let j = i; j < Math.min(i + 12, length); j++) {
            chunk.push(`0x${(`0${bytes[start + j].toString(16)}`).slice(-2)}`);
        }
        lines.push(`    ${chunk.join(', ')}${i + 12 < length ? ',' : ''}`);
    }
    return lines.join('\n');
};

const peToC = (buffer, fileName) => {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    if (bytes.length < 0x40 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
        throw new Error('不是有效的 Windows PE 文件（缺少 MZ 头）');
    }

    const peOffset = view.getUint32(0x3c, true);
    if (peOffset + 24 > bytes.length ||
        bytes[peOffset] !== 0x50 || bytes[peOffset + 1] !== 0x45) {
        throw new Error('不是有效的 Windows PE 文件（缺少 PE 签名）');
    }

    const machine = view.getUint16(peOffset + 4, true);
    const sectionCount = Math.min(view.getUint16(peOffset + 6, true), MAX_SECTION_COUNT);
    const optionalHeaderSize = view.getUint16(peOffset + 20, true);
    const optionalHeaderOffset = peOffset + 24;
    const magic = view.getUint16(optionalHeaderOffset, true);
    const is64Bit = magic === 0x20b;
    if (magic !== 0x10b && magic !== 0x20b) {
        throw new Error('无法识别的 PE 可选头格式');
    }

    const entryPointRva = view.getUint32(optionalHeaderOffset + 16, true);
    const imageBase = is64Bit ?
        Number(view.getBigUint64(optionalHeaderOffset + 24, true)) :
        view.getUint32(optionalHeaderOffset + 28, true);
    const sizeOfHeaders = view.getUint32(optionalHeaderOffset + 60, true);
    const dataDirectoryOffset = optionalHeaderOffset + (is64Bit ? 112 : 96);

    const sections = [];
    const sectionTableOffset = optionalHeaderOffset + optionalHeaderSize;
    for (let i = 0; i < sectionCount; i++) {
        const offset = sectionTableOffset + (i * 40);
        if (offset + 40 > bytes.length) break;
        sections.push({
            name: readAscii(bytes, offset, 8) || `section${i}`,
            virtualSize: view.getUint32(offset + 8, true),
            virtualAddress: view.getUint32(offset + 12, true),
            rawSize: view.getUint32(offset + 16, true),
            rawPointer: view.getUint32(offset + 20, true),
            characteristics: view.getUint32(offset + 36, true)
        });
    }

    const rvaToOffset = rva => {
        for (const section of sections) {
            const span = Math.max(section.virtualSize, section.rawSize);
            if (rva >= section.virtualAddress && rva < section.virtualAddress + span) {
                return section.rawPointer + (rva - section.virtualAddress);
            }
        }
        if (rva < sizeOfHeaders && rva < bytes.length) return rva;
        return -1;
    };

    const imports = [];
    const importDirectoryRva = dataDirectoryOffset + 8 <= bytes.length ?
        view.getUint32(dataDirectoryOffset + 8, true) : 0;
    const importDirectoryOffset = importDirectoryRva > 0 ? rvaToOffset(importDirectoryRva) : -1;
    if (importDirectoryOffset >= 0) {
        for (let i = 0; i < MAX_IMPORT_COUNT; i++) {
            const descriptor = importDirectoryOffset + (i * 20);
            if (descriptor + 20 > bytes.length) break;
            const originalFirstThunk = view.getUint32(descriptor, true);
            const nameRva = view.getUint32(descriptor + 12, true);
            const firstThunk = view.getUint32(descriptor + 16, true);
            if (originalFirstThunk === 0 && nameRva === 0 && firstThunk === 0) break;

            const dllName = readAscii(bytes, rvaToOffset(nameRva), 64);
            if (!dllName) continue;

            const thunkRva = originalFirstThunk || firstThunk;
            const thunkOffset = rvaToOffset(thunkRva);
            const thunkSize = is64Bit ? 8 : 4;
            if (thunkOffset < 0) {
                imports.push({dll: dllName, name: '（无法读取导入名称）'});
                continue;
            }
            for (let j = 0; j < MAX_IMPORT_COUNT; j++) {
                const entryOffset = thunkOffset + (j * thunkSize);
                if (entryOffset + thunkSize > bytes.length) break;
                let isOrdinal;
                let ordinal;
                let importNameRva;
                if (is64Bit) {
                    const rawThunk = view.getBigUint64(entryOffset, true);
                    if (rawThunk === 0n) break;
                    isOrdinal = (rawThunk & 0x8000000000000000n) !== 0n;
                    ordinal = Number(rawThunk & 0xffffn);
                    importNameRva = Number(rawThunk & 0x7fffffffn);
                } else {
                    const rawThunk = view.getUint32(entryOffset, true);
                    if (rawThunk === 0) break;
                    isOrdinal = (rawThunk & 0x80000000) !== 0;
                    ordinal = rawThunk & 0xffff;
                    importNameRva = rawThunk & 0x7fffffff;
                }
                if (isOrdinal) {
                    imports.push({dll: dllName, name: `#${ordinal}`});
                    continue;
                }
                const importNameOffset = rvaToOffset(importNameRva);
                const importName = importNameOffset >= 0 ?
                    readAscii(bytes, importNameOffset + 2, 128) : '';
                imports.push({dll: dllName, name: importName || '（未知导入）'});
            }
        }
    }

    const strings = [];
    let run = '';
    let runStart = 0;
    for (let i = 0; i <= bytes.length; i++) {
        const code = i < bytes.length ? bytes[i] : 0;
        if (code >= 0x20 && code <= 0x7e) {
            if (!run) runStart = i;
            run += String.fromCharCode(code);
        } else {
            if (run.length >= 5) {
                strings.push({offset: runStart, text: run.substring(0, 120)});
                if (strings.length >= MAX_STRING_COUNT) break;
            }
            run = '';
        }
    }

    const lines = [];
    lines.push('/*');
    lines.push(' * x86Wnhchl 自动生成的 C 代码');
    lines.push(` * 源文件: ${fileName}`);
    lines.push(` * 文件大小: ${bytes.length} 字节`);
    lines.push(` * 架构: ${MACHINE_NAMES[machine] || `未知 (0x${machine.toString(16)})`}`);
    lines.push(` * 入口点 RVA: 0x${entryPointRva.toString(16)} (VA: 0x${(imageBase + entryPointRva).toString(16)})`);
    lines.push(` * 节数量: ${sections.length}`);
    lines.push(' *');
    lines.push(' * 说明: 本文件还原的是 PE 结构、节数据、导入函数与可打印字符串，');
    lines.push(' *       不是可重新编译的原始程序源码。');
    lines.push(' */');
    lines.push('');
    lines.push('#include <stdint.h>');
    lines.push('#include <stddef.h>');
    lines.push('');
    lines.push(`#define IMAGE_BASE 0x${imageBase.toString(16)}${imageBase > 0xffffffff ? 'ull' : 'u'}`);
    lines.push(`#define ENTRY_POINT_RVA 0x${entryPointRva.toString(16)}u`);
    lines.push('');

    sections.forEach((section, index) => {
        const length = Math.min(section.rawSize, MAX_SECTION_BYTES);
        lines.push(`/* 节 ${index}: ${section.name}  VA=0x${section.virtualAddress.toString(16)}  ` +
            `大小=${section.rawSize} 字节 */`);
        if (length > 0 && section.rawPointer + length <= bytes.length) {
            const identifier = sanitizeIdentifier(section.name) || `section_${index}`;
            lines.push(`static const unsigned char ${identifier}[${length}] = {`);
            lines.push(formatBytes(bytes, section.rawPointer, length));
            lines.push('};');
            if (section.rawSize > length) {
                lines.push(`/* 注意: 仅保留前 ${length} 字节，原始大小 ${section.rawSize} 字节 */`);
            }
        } else {
            lines.push('/* 该节没有可读取的原始数据 */');
        }
        lines.push('');
    });

    lines.push('/* 导入函数表 */');
    lines.push('typedef struct {');
    lines.push('    const char *dll;');
    lines.push('    const char *name;');
    lines.push('} imported_function_t;');
    lines.push('');
    if (imports.length > 0) {
        lines.push('static const imported_function_t imports[] = {');
        imports.forEach(item => {
            lines.push(`    {"${escapeCString(item.dll)}", "${escapeCString(item.name)}"},`);
        });
        lines.push('};');
    } else {
        lines.push('/* 未解析到导入函数 */');
    }
    lines.push('');

    lines.push('/* 可打印字符串 */');
    if (strings.length > 0) {
        lines.push(`static const char *strings[${strings.length}] = {`);
        strings.forEach(item => {
            lines.push(`    "${escapeCString(item.text)}", /* 偏移 0x${item.offset.toString(16)} */`);
        });
        lines.push('};');
    } else {
        lines.push('/* 未发现长度大于 4 的可打印字符串 */');
    }
    lines.push('');
    lines.push('/* 文件尾 */');
    lines.push('');

    return lines.join('\n');
};

export {
    peToC
};

export default peToC;
