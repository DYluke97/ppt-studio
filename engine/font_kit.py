#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
ppt_font_kit.py
===============
Curated Open-Source Commercial-Free (SIL OFL 1.1) Font Manager, Windows Silent
Installer, Pure-Python OpenType `name`-table Inspector, and 10 Golden Typography
Recipes for the PPT Studio Workflow.

Storage & Sync:
- Raw font archives (`.ttf` / `.otf` + `OFL.txt`) live in the configured font directory:
  `PPT_STUDIO_FONTS_DIR` (or `ppt-studio.config.json`)
- Supports silent user-level installation on Windows (`%LOCALAPPDATA%\Microsoft\Windows\Fonts`)
  and Linux/macOS (`~/.local/share/fonts` or `~/Library/Fonts`).
"""

from __future__ import annotations

import argparse
import ctypes
import dataclasses
import io
import json
import os
import re
import shutil
import struct
import sys
import urllib.request
try:
    import winreg
except ImportError:  # macOS / Linux
    winreg = None  # type: ignore[assignment]
import zipfile
from pathlib import Path
from typing import Any

from PIL import ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
MAIN_REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

USER_FONTS_DIR = (
    Path(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts"))
    if sys.platform == "win32"
    else (Path.home() / "Library" / "Fonts" if sys.platform == "darwin" else Path.home() / ".local" / "share" / "fonts")
)
SYS_FONTS_DIR = Path(r"C:\Windows\Fonts") if sys.platform == "win32" else Path("/usr/share/fonts")
HKCU_FONTS_KEY = r"Software\Microsoft\Windows NT\CurrentVersion\Fonts"


def resolve_font_library_root() -> Path:
    from engine.config import resolve_fonts_dir
    return resolve_fonts_dir()


# ---------------------------------------------------------------------------
# Curated 27 Open-Source Commercial-Free Fonts (Direct Verified URLs, SIL OFL)
# ---------------------------------------------------------------------------

OPEN_FONT_SPECS: list[dict[str, Any]] = [
    # --- 01_中文现代黑体与潮流标题 ---
    {
        "id": "smiley_sans",
        "display_cn": "得意黑",
        "category": "01_中文现代黑体与潮流标题",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["潮流斜体", "窄高醒目", "发布会标题", "年轻科技"],
        "aliases": ["得意黑", "smiley", "smiley sans", "斜体黑", "潮流标题", "得意黑斜体"],
        "urls": [
            {
                "url": "https://github.com/atelier-anchor/smiley-sans/releases/download/v2.0.1/smiley-sans-v2.0.1.zip",
                "type": "zip",
                "pick": ["SmileySans-Oblique.ttf", ".ttf"],
                "filename": "SmileySans-Oblique.ttf",
            }
        ],
    },
    {
        "id": "lxgw_neo_xihei",
        "display_cn": "霞鹜新晰黑",
        "category": "01_中文现代黑体与潮流标题",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["清爽现代无衬线", "屏幕高可读", "科技UI", "咨询报告正文"],
        "aliases": ["霞鹜新晰黑", "新晰黑", "neo xihei", "lxgw neo xihei", "现代黑体"],
        "urls": [
            {
                "url": "https://github.com/lxgw/LxgwNeoXiHei/releases/download/v1.309/LXGWNeoXiHei.ttf",
                "type": "direct",
                "filename": "LXGWNeoXiHei.ttf",
            }
        ],
    },
    {
        "id": "lxgw_marker_gothic",
        "display_cn": "霞鹜漫黑",
        "category": "01_中文现代黑体与潮流标题",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["宽厚醒目", "新消费海报", "活泼现代", "品牌活动"],
        "aliases": ["霞鹜漫黑", "漫黑", "marker gothic", "lxgw marker gothic"],
        "urls": [
            {
                "url": "https://github.com/lxgw/LxgwMarkerGothic/releases/download/v1.012/LxgwMarkerGothic-v1.012.zip",
                "type": "zip",
                "pick": ["LXGWMarkerGothic-Regular.ttf", ".ttf"],
                "filename": "LXGWMarkerGothic-Regular.ttf",
            }
        ],
    },
    # --- 02_中文出版宋体与文艺楷书 ---
    {
        "id": "lxgw_wenkai_gb",
        "display_cn": "霞鹜文楷 GB",
        "category": "02_中文出版宋体与文艺楷书",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["温润书卷气", "东方静奢", "人文社区", "学术讲义"],
        "aliases": ["霞鹜文楷", "文楷", "wenkai", "lxgw wenkai", "lxgw wenkai gb", "文楷gb", "书卷楷体"],
        "urls": [
            {
                "url": "https://github.com/lxgw/LxgwWenkaiGB/releases/download/v1.530/LXGWWenKaiGB-Regular.ttf",
                "type": "direct",
                "filename": "LXGWWenKaiGB-Regular.ttf",
            },
            {
                "url": "https://github.com/lxgw/LxgwWenkaiGB/releases/download/v1.530/LXGWWenKaiGB-Medium.ttf",
                "type": "direct",
                "filename": "LXGWWenKaiGB-Medium.ttf",
            },
        ],
    },
    {
        "id": "lxgw_neo_zhisong",
        "display_cn": "霞鹜新致宋",
        "category": "02_中文出版宋体与文艺楷书",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["杂志出版宋体", "高级衬线", "社论长文", "文艺静奢"],
        "aliases": ["霞鹜新致宋", "新致宋", "neo zhisong", "lxgw neo zhisong", "杂志宋体"],
        "urls": [
            {
                "url": "https://github.com/lxgw/LxgwNeoZhiSong/releases/download/v1.071/LXGWNeoZhiSong.ttf",
                "type": "direct",
                "filename": "LXGWNeoZhiSong.ttf",
            }
        ],
    },
    {
        "id": "lxgw_heart_serif",
        "display_cn": "霞鹜铭心宋",
        "category": "02_中文出版宋体与文艺楷书",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["古典人文宋", "柔和笔锋", "茶饮文旅", "人文专题"],
        "aliases": ["霞鹜铭心宋", "铭心宋", "heart serif", "lxgw heart serif", "古典宋体"],
        "urls": [
            {
                "url": "https://github.com/lxgw/LxgwHeartSerif/releases/download/v1.011/LXGWHeartSerif.ttf",
                "type": "direct",
                "filename": "LXGWHeartSerif.ttf",
            }
        ],
    },
    {
        "id": "lxgw_zhenkai",
        "display_cn": "霞鹜臻楷",
        "category": "02_中文出版宋体与文艺楷书",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["粗楷有力", "厚重文雅", "政务标题", "品牌副题"],
        "aliases": ["霞鹜臻楷", "臻楷", "zhenkai", "lxgw zhenkai", "粗楷"],
        "urls": [
            {
                "url": "https://github.com/lxgw/LxgwZhenKai/releases/download/v0.828/LXGWZhenKaiSlabGB-Regular.ttf",
                "type": "direct",
                "filename": "LXGWZhenKaiSlabGB-Regular.ttf",
            }
        ],
    },
    {
        "id": "zcool_xiaowei",
        "display_cn": "站酷小薇LOGO体",
        "category": "02_中文出版宋体与文艺楷书",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["纤细雅致", "高定标语", "美妆奢品", "徽标标题"],
        "aliases": ["站酷小薇", "小薇体", "小薇logo体", "zcool xiaowei", "xiaowei"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/zcoolxiaowei/ZCOOLXiaoWei-Regular.ttf",
                "type": "direct",
                "filename": "ZCOOLXiaoWei-Regular.ttf",
            }
        ],
    },
    # --- 03_中文书法行草与国风艺术 ---
    {
        "id": "ma_shan_zheng",
        "display_cn": "马善政毛笔楷书",
        "category": "03_中文书法行草与国风艺术",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["楷书毛笔", "国风封面", "端庄大气", "诗意主标题"],
        "aliases": ["马善政", "马善政毛笔楷书", "ma shan zheng", "毛笔楷书", "书法楷体"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/mashanzheng/MaShanZheng-Regular.ttf",
                "type": "direct",
                "filename": "MaShanZheng-Regular.ttf",
            }
        ],
    },
    {
        "id": "zhi_mang_xing",
        "display_cn": "钟齐志莽行书",
        "category": "03_中文书法行草与国风艺术",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["潇洒行书", "国潮主视觉", "文旅盛典", "艺术挥毫"],
        "aliases": ["钟齐志莽", "志莽行书", "zhi mang xing", "行书", "国潮行书"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/zhimangxing/ZhiMangXing-Regular.ttf",
                "type": "direct",
                "filename": "ZhiMangXing-Regular.ttf",
            }
        ],
    },
    {
        "id": "long_cang",
        "display_cn": "龙藏行楷",
        "category": "03_中文书法行草与国风艺术",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["俊逸行楷", "古典诗文", "章节题签", "水墨美学"],
        "aliases": ["龙藏体", "龙藏行楷", "long cang", "行楷"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/longcang/LongCang-Regular.ttf",
                "type": "direct",
                "filename": "LongCang-Regular.ttf",
            }
        ],
    },
    {
        "id": "liu_jian_mao_cao",
        "display_cn": "流江毛草",
        "category": "03_中文书法行草与国风艺术",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["写意狂草", "文化海报", "点缀印签", "东方意境"],
        "aliases": ["流江毛草", "毛草", "liu jian mao cao", "草书"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/liujianmaocao/LiuJianMaoCao-Regular.ttf",
                "type": "direct",
                "filename": "LiuJianMaoCao-Regular.ttf",
            }
        ],
    },
    # --- 04_中文圆体手写与新消费 ---
    {
        "id": "yozai_font",
        "display_cn": "悠哉手写体",
        "category": "04_中文圆体手写与新消费",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["治愈手写", "温情社区", "批注卡片", "书信手账"],
        "aliases": ["悠哉手写体", "悠哉体", "yozai", "手写体", "手账字体"],
        "urls": [
            {
                "url": "https://github.com/lxgw/yozai-font/releases/download/v0.868/Yozai-Regular.ttf",
                "type": "direct",
                "filename": "Yozai-Regular.ttf",
            },
            {
                "url": "https://github.com/lxgw/yozai-font/releases/download/v0.868/Yozai-Medium.ttf",
                "type": "direct",
                "filename": "Yozai-Medium.ttf",
            },
        ],
    },
    {
        "id": "zcool_qingke_huangyou",
        "display_cn": "站酷庆科黄油体",
        "category": "04_中文圆体手写与新消费",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["圆润几何", "轻食茶饮", "亲子教育", "友好好读"],
        "aliases": ["站酷庆科黄油体", "黄油体", "qingke huangyou", "zcool qingke huangyou", "圆体"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/zcoolqingkehuangyou/ZCOOLQingKeHuangYou-Regular.ttf",
                "type": "direct",
                "filename": "ZCOOLQingKeHuangYou-Regular.ttf",
            }
        ],
    },
    {
        "id": "zcool_kuaile",
        "display_cn": "站酷快乐体",
        "category": "04_中文圆体手写与新消费",
        "lang": "cjk",
        "license": "SIL OFL 1.1",
        "style_tags": ["俏皮卡通", "促销活动", "青年社群", "趣味标签"],
        "aliases": ["站酷快乐体", "快乐体", "zcool kuaile", "kuaile"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/zcoolkuaile/ZCOOLKuaiLe-Regular.ttf",
                "type": "direct",
                "filename": "ZCOOLKuaiLe-Regular.ttf",
            }
        ],
    },
    # --- 05_西文大数字海报与科技等宽 ---
    {
        "id": "bebas_neue",
        "display_cn": "Bebas Neue 大字海报",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["超窄高大数字", "发布会冲击", "KPI看板", "全大写"],
        "aliases": ["bebas", "bebas neue", "窄高数字", "大数字"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/BebasNeue-Regular.ttf",
                "type": "direct",
                "filename": "BebasNeue-Regular.ttf",
            }
        ],
    },
    {
        "id": "anton",
        "display_cn": "Anton 粗壮标题",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["厚重海报数字", "新粗野主义", "运动潮牌"],
        "aliases": ["anton", "粗体数字", "粗暴标题"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/anton/Anton-Regular.ttf",
                "type": "direct",
                "filename": "Anton-Regular.ttf",
            }
        ],
    },
    {
        "id": "oswald",
        "display_cn": "Oswald 紧致数字",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["商业报表数字", "紧凑页眉", "瑞士卡片"],
        "aliases": ["oswald", "紧致数字"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/oswald/Oswald%5Bwght%5D.ttf",
                "type": "direct",
                "filename": "Oswald-VF.ttf",
            }
        ],
    },
    {
        "id": "dm_serif_display",
        "display_cn": "DM Serif Display 杂志衬线",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["高反差刊头", "电子杂志", "静奢画报", "优雅大引号"],
        "aliases": ["dm serif", "dm serif display", "杂志衬线"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf",
                "type": "direct",
                "filename": "DMSerifDisplay-Regular.ttf",
            }
        ],
    },
    {
        "id": "abril_fatface",
        "display_cn": "Abril Fatface 时装刊头",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["高对比雕版", "时尚期刊", "超大章节号"],
        "aliases": ["abril", "abril fatface", "时装衬线"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/abrilfatface/AbrilFatface-Regular.ttf",
                "type": "direct",
                "filename": "AbrilFatface-Regular.ttf",
            }
        ],
    },
    {
        "id": "playfair_display",
        "display_cn": "Playfair Display 奢品衬线",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["高定奢品", "品牌故事", "高端酒店文旅"],
        "aliases": ["playfair", "playfair display", "奢品衬线"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf",
                "type": "direct",
                "filename": "PlayfairDisplay-VF.ttf",
            }
        ],
    },
    {
        "id": "cinzel",
        "display_cn": "Cinzel 古典碑铭体",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["黑金盛典", "古典礼赞", "全大写碑刻"],
        "aliases": ["cinzel", "碑铭体", "鎏金英文"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/cinzel/Cinzel%5Bwght%5D.ttf",
                "type": "direct",
                "filename": "Cinzel-VF.ttf",
            }
        ],
    },
    {
        "id": "poppins",
        "display_cn": "Poppins 现代几何",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["纯圆几何", "SaaS界面", "现代咨询"],
        "aliases": ["poppins", "现代几何英文"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Regular.ttf",
                "type": "direct",
                "filename": "Poppins-Regular.ttf",
            },
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/poppins/Poppins-Bold.ttf",
                "type": "direct",
                "filename": "Poppins-Bold.ttf",
            },
        ],
    },
    {
        "id": "lato",
        "display_cn": "Lato 温暖商务",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["商务汇报", "高可读英文数字", "企业白皮书"],
        "aliases": ["lato", "商务英文"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Regular.ttf",
                "type": "direct",
                "filename": "Lato-Regular.ttf",
            },
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Bold.ttf",
                "type": "direct",
                "filename": "Lato-Bold.ttf",
            },
        ],
    },
    {
        "id": "chakra_petch",
        "display_cn": "Chakra Petch 机甲硬核",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["切角机甲", "机器人工业", "新能源指标", "硬科技"],
        "aliases": ["chakra", "chakra petch", "机甲数字", "切角科技体"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/chakrapetch/ChakraPetch-Regular.ttf",
                "type": "direct",
                "filename": "ChakraPetch-Regular.ttf",
            },
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/chakrapetch/ChakraPetch-Bold.ttf",
                "type": "direct",
                "filename": "ChakraPetch-Bold.ttf",
            },
        ],
    },
    {
        "id": "jetbrains_mono",
        "display_cn": "JetBrains Mono 极客等宽",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["参数眉标", "架构编号", "代码数据", "蓝图坐标"],
        "aliases": ["jetbrains", "jetbrains mono", "极客等宽", "代码字体"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
                "type": "direct",
                "filename": "JetBrainsMono-VF.ttf",
            }
        ],
    },
    {
        "id": "share_tech_mono",
        "display_cn": "Share Tech Mono 雷达HUD",
        "category": "05_西文大数字海报与科技等宽",
        "lang": "latin",
        "license": "SIL OFL 1.1",
        "style_tags": ["蓝图标尺", "精密制造", "雷达坐标", "工程铭牌"],
        "aliases": ["share tech mono", "sharetechmono", "蓝图等宽", "hud字体"],
        "urls": [
            {
                "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/sharetechmono/ShareTechMono-Regular.ttf",
                "type": "direct",
                "filename": "ShareTechMono-Regular.ttf",
            }
        ],
    },
]

# Pre-installed safe local system fonts included in unified lookup
PREINSTALLED_FONTS: list[dict[str, Any]] = [
    {"id": "noto_serif_sc", "display_cn": "思源宋体", "family": "Noto Serif SC", "aliases": ["思源宋体", "noto serif sc", "宋体"]},
    {"id": "noto_sans_sc", "display_cn": "思源黑体", "family": "Noto Sans SC", "aliases": ["思源黑体", "noto sans sc", "黑体"]},
    {"id": "msyh", "display_cn": "微软雅黑", "family": "Microsoft YaHei", "aliases": ["微软雅黑", "yahei", "microsoft yahei"]},
    {"id": "bahnschrift", "display_cn": "Bahnschrift 工业数字", "family": "Bahnschrift", "aliases": ["bahnschrift", "工业数字"]},
    {"id": "consolas", "display_cn": "Consolas 控制台等宽", "family": "Consolas", "aliases": ["consolas"]},
    {"id": "opposans", "display_cn": "OPPO Sans", "family": "OPPOSans R", "aliases": ["opposans", "oppo sans"]},
    {"id": "fengyasong", "display_cn": "猫啃网风雅宋", "family": "猫啃网风雅宋", "aliases": ["猫啃网风雅宋", "风雅宋"]},
    {"id": "xiiaxingkai", "display_cn": "演示夏行楷", "family": "演示夏行楷", "aliases": ["演示夏行楷", "夏行楷"]},
    {"id": "shangshou", "display_cn": "上首至尊书法体", "family": "039-上首至尊书法体", "aliases": ["上首至尊书法体", "039-上首至尊书法体"]},
]


# ---------------------------------------------------------------------------
# Pure-Python OpenType `name` Table Parser
# ---------------------------------------------------------------------------

def read_font_names(font_path: Path) -> dict[str, str]:
    """Parse SFNT `name` table in pure Python; returns English & ZH-CN family/full names."""
    result: dict[str, str] = {}
    data = font_path.read_bytes()
    if len(data) >= 12:
        sfnt_ver = data[:4]
        if sfnt_ver in (b"\x00\x01\x00\x00", b"OTTO", b"true"):
            num_tables = struct.unpack(">H", data[4:6])[0]
            name_off = name_len = 0
            for i in range(num_tables):
                rec_off = 12 + i * 16
                if rec_off + 16 > len(data):
                    break
                tag = data[rec_off : rec_off + 4]
                if tag == b"name":
                    name_off, name_len = struct.unpack(">II", data[rec_off + 8 : rec_off + 16])
                    break
            if name_off and name_off + name_len <= len(data):
                tbl = data[name_off : name_off + name_len]
                if len(tbl) >= 6:
                    _, count, str_off = struct.unpack(">HHH", tbl[:6])
                    for i in range(count):
                        r_off = 6 + i * 12
                        if r_off + 12 > len(tbl):
                            break
                        plat, enc, lang, nid, length, offset = struct.unpack(">HHHHHH", tbl[r_off : r_off + 12])
                        s_start = str_off + offset
                        s_end = s_start + length
                        if s_end > len(tbl):
                            continue
                        raw = tbl[s_start:s_end]
                        if plat == 3 and enc in (1, 10):
                            try:
                                text = raw.decode("utf-16-be", errors="ignore").strip("\x00 ")
                            except Exception:
                                continue
                            if not text:
                                continue
                            if lang == 0x0409:
                                if nid == 1 and "en_family" not in result:
                                    result["en_family"] = text
                                elif nid == 4 and "en_full" not in result:
                                    result["en_full"] = text
                                elif nid == 16 and "en_typo" not in result:
                                    result["en_typo"] = text
                            elif lang == 0x0804:
                                if nid == 1 and "zh_family" not in result:
                                    result["zh_family"] = text
                                elif nid == 4 and "zh_full" not in result:
                                    result["zh_full"] = text
                                elif nid == 16 and "zh_typo" not in result:
                                    result["zh_typo"] = text
                            elif nid == 1 and "any_family" not in result:
                                result["any_family"] = text

    try:
        pf = ImageFont.truetype(str(font_path), 24)
        p_fam, p_style = pf.getname()
        if p_fam:
            result["pil_family"] = p_fam
        if p_style:
            result["pil_style"] = p_style
    except Exception:
        pass

    result["canonical_family"] = (
        result.get("en_typo")
        or result.get("en_family")
        or result.get("pil_family")
        or result.get("zh_family")
        or font_path.stem
    )
    return result


# ---------------------------------------------------------------------------
# Silent User-Level Windows Installer + GDI Font Notification
# ---------------------------------------------------------------------------

def _notify_windows_font_change(font_file: Path) -> None:
    try:
        ctypes.windll.gdi32.AddFontResourceW(str(font_file))
        HWND_BROADCAST = 0xFFFF
        WM_FONTCHANGE = 0x001D
        SMTO_ABORTIFHUNG = 0x0002
        ctypes.windll.user32.SendMessageTimeoutW(
            HWND_BROADCAST, WM_FONTCHANGE, 0, 0, SMTO_ABORTIFHUNG, 1000, None
        )
    except Exception:
        pass


def install_font_user(font_path: Path) -> tuple[bool, str]:
    """Install TTF/OTF into the current user's OS font folder."""
    if not font_path.exists():
        return False, f"missing: {font_path}"
    USER_FONTS_DIR.mkdir(parents=True, exist_ok=True)
    dst = USER_FONTS_DIR / font_path.name
    if not dst.exists() or dst.stat().st_size != font_path.stat().st_size:
        shutil.copy2(font_path, dst)

    names = read_font_names(dst)
    if winreg is not None and sys.platform == "win32":
        ext_tag = "(OpenType)" if dst.suffix.lower() == ".otf" else "(TrueType)"
        reg_title = names.get("en_full") or names.get("canonical_family") or dst.stem
        reg_key_name = reg_title if reg_title.endswith(ext_tag) else f"{reg_title} {ext_tag}"
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, HKCU_FONTS_KEY) as k:
            winreg.SetValueEx(k, reg_key_name, 0, winreg.REG_SZ, str(dst))
        _notify_windows_font_change(dst)
    return True, names["canonical_family"]


def list_installed_font_names() -> set[str]:
    """Collect installed font names from OS registry (Windows) + user/system font dirs."""
    out: set[str] = set()
    if winreg is not None and sys.platform == "win32":
        for root_hive, key_path in (
            (winreg.HKEY_LOCAL_MACHINE, HKCU_FONTS_KEY),
            (winreg.HKEY_CURRENT_USER, HKCU_FONTS_KEY),
        ):
            try:
                with winreg.OpenKey(root_hive, key_path) as k:
                    n = winreg.QueryInfoKey(k)[1]
                    for i in range(n):
                        vname = winreg.EnumValue(k, i)[0]
                        clean = re.sub(r"\s*\((TrueType|OpenType|All res)\)\s*$", "", vname, flags=re.IGNORECASE).strip()
                        if clean:
                            out.add(clean.lower())
            except Exception:
                pass
    for d in (USER_FONTS_DIR, SYS_FONTS_DIR):
        if d.exists():
            for f in d.rglob("*"):
                if f.is_file() and f.suffix.lower() in (".ttf", ".otf", ".ttc"):
                    out.add(f.stem.lower())
    return out


# ---------------------------------------------------------------------------
# Cloud Download & Font Catalog Generation
# ---------------------------------------------------------------------------

def _download_bytes(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Antigravity PPTStudio)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def download_all_fonts(install: bool = True, force: bool = False) -> dict[str, Any]:
    root = resolve_font_library_root()
    root.mkdir(parents=True, exist_ok=True)
    USER_FONTS_DIR.mkdir(parents=True, exist_ok=True)

    catalog_entries: list[dict[str, Any]] = []
    ok_files = 0
    failed_files: list[str] = []

    for spec in OPEN_FONT_SPECS:
        cat_dir = root / spec["category"]
        cat_dir.mkdir(parents=True, exist_ok=True)
        font_files: list[Path] = []
        family_candidates: list[str] = []
        zh_names: list[str] = []

        for item in spec["urls"]:
            url = item["url"]
            fname = item["filename"]
            dst = cat_dir / fname
            if force or not dst.exists() or dst.stat().st_size < 10_000:
                try:
                    raw = _download_bytes(url, timeout=45)
                    if item["type"] == "zip":
                        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                            members = zf.namelist()
                            picked = None
                            for pref in item["pick"]:
                                for m in members:
                                    if m.lower().endswith(pref.lower()) and "__MACOSX" not in m:
                                        picked = m
                                        break
                                if picked:
                                    break
                            if not picked:
                                raise RuntimeError(f"No font file found in zip: {url}")
                            dst.write_bytes(zf.read(picked))
                            # Save license if present
                            for m in members:
                                bm = os.path.basename(m).lower()
                                if bm in ("ofl.txt", "license", "license.txt", "license.md"):
                                    lic_dst = cat_dir / f"{spec['id']}_{os.path.basename(m)}"
                                    if not lic_dst.exists():
                                        lic_dst.write_bytes(zf.read(m))
                                    break
                    else:
                        dst.write_bytes(raw)
                except Exception as exc:
                    failed_files.append(f"{spec['display_cn']} ({fname}): {exc}")
                    print(f"[ERR] {spec['display_cn']} -> {fname}: {exc}")
                    continue

            if dst.exists() and dst.stat().st_size >= 10_000:
                ok_files += 1
                font_files.append(dst)
                meta = read_font_names(dst)
                family_candidates.append(meta["canonical_family"])
                if meta.get("zh_family"):
                    zh_names.append(meta["zh_family"])
                if install:
                    _, inst_fam = install_font_user(dst)
                    print(f"[OK] {spec['display_cn']:16s} | {dst.name:30s} -> Family='{inst_fam}' (zh={meta.get('zh_family', '')})")

        canonical_family = family_candidates[0] if family_candidates else spec["display_cn"]
        catalog_entries.append(
            {
                "id": spec["id"],
                "display_cn": spec["display_cn"],
                "family": canonical_family,
                "en_family": canonical_family,
                "zh_family": zh_names[0] if zh_names else "",
                "category": spec["category"],
                "lang": spec["lang"],
                "license": spec["license"],
                "style_tags": spec["style_tags"],
                "aliases": sorted(set(spec["aliases"] + [canonical_family.lower()] + ([zh_names[0].lower()] if zh_names else []))),
                "files": [str(f.relative_to(root)).replace("\\", "/") for f in font_files],
                "installed": bool(font_files and install),
            }
        )

    catalog = {
        "schemaVersion": 1,
        "root": str(root),
        "open_fonts_count": len(catalog_entries),
        "open_fonts": catalog_entries,
        "preinstalled_fonts": PREINSTALLED_FONTS,
        "recipes": FONT_RECIPES,
    }
    cat_path = root / "font_catalog.json"
    cat_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"=== Synced {ok_files} open-source font files across {len(catalog_entries)} families; failures={len(failed_files)} ===")
    print("Catalog:", cat_path)
    return catalog


# ---------------------------------------------------------------------------
# 10 Golden Typography Recipes (Directional Selection by User Keyword)
# ---------------------------------------------------------------------------

FONT_RECIPES: dict[str, dict[str, Any]] = {
    "guofeng_shufa": {
        "name_cn": "国风书法 · 文化文旅",
        "scenarios": ["文旅", "国风", "非遗", "城市文化", "品牌故事", "节庆"],
        "keywords": ["国风", "书法", "毛笔", "宣纸", "长恨歌", "文旅", "传统"],
        "heading": "Ma Shan Zheng",
        "subhead": "LXGW Neo ZhiSong",
        "body": "LXGW WenKai GB",
        "num": "Cinzel",
        "mono": "LXGW WenKai GB",
        "calligraphy": "Zhi Mang Xing",
    },
    "oriental_editorial": {
        "name_cn": "东方静奢 · 书卷杂志",
        "scenarios": ["茶饮美学", "家居建筑", "文创品牌", "人物简介", "画册提案"],
        "keywords": ["东方", "静奢", "茶室", "文楷", "铭心宋", "文艺", "刊物"],
        "heading": "LXGW Neo ZhiSong",
        "subhead": "LXGW WenKai GB",
        "body": "Microsoft YaHei",
        "num": "Cormorant Garamond",
        "mono": "Consolas",
        "calligraphy": "Long Cang",
    },
    "gov_dignified": {
        "name_cn": "高定政务 · 白皮书汇报",
        "scenarios": ["基层治理", "政府汇报", "白皮书", "国企述职", "党建总结"],
        "keywords": ["政务", "政府", "红金", "机关", "白皮书", "工作方案"],
        "heading": "Noto Serif SC",
        "subhead": "LXGW ZhenKai Slab GB",
        "body": "Microsoft YaHei",
        "num": "Bahnschrift",
        "mono": "Consolas",
        "calligraphy": "Ma Shan Zheng",
    },
    "trend_launch": {
        "name_cn": "潮流发布会 · 强视觉冲击",
        "scenarios": ["新品发布会", "潮玩数码", "互联网峰会", "品牌年轻化"],
        "keywords": ["得意黑", "潮流", "发布会", "年轻", "斜体", "视觉冲击"],
        "heading": "Smiley Sans",
        "subhead": "LXGW Neo XiHei",
        "body": "Microsoft YaHei",
        "num": "Bebas Neue",
        "mono": "JetBrains Mono",
        "calligraphy": "Smiley Sans",
    },
    "hardtech_industrial": {
        "name_cn": "硬核科技 · 智能制造",
        "scenarios": ["机器人", "AI模型", "工业制造", "新能源汽车", "芯片半导体"],
        "keywords": ["科技", "机甲", "蓝图", "工业", "新能源", "AI", "代码"],
        "heading": "Microsoft YaHei",
        "subhead": "LXGW Neo XiHei",
        "body": "Microsoft YaHei",
        "num": "Chakra Petch",
        "mono": "JetBrains Mono",
        "calligraphy": "Share Tech Mono",
    },
    "swiss_consulting": {
        "name_cn": "瑞士精密 · 战略咨询",
        "scenarios": ["融资路演", "战略复盘", "经营分析", "SaaS架构"],
        "keywords": ["瑞士", "麦肯锡", "咨询", "路演", "财务", "商务"],
        "heading": "LXGW Neo XiHei",
        "subhead": "Microsoft YaHei",
        "body": "Microsoft YaHei",
        "num": "Oswald",
        "mono": "JetBrains Mono",
        "calligraphy": "Poppins",
    },
    "luxury_magazine": {
        "name_cn": "高定杂志 · 黑金奢品",
        "scenarios": ["高端地产", "奢品零售", "VIP权益", "艺术展陈"],
        "keywords": ["杂志", "黑金", "奢品", "时尚", "编辑", "小薇"],
        "heading": "ZCOOL XiaoWei",
        "subhead": "DM Serif Display",
        "body": "Microsoft YaHei",
        "num": "Playfair Display",
        "mono": "Lato",
        "calligraphy": "Abril Fatface",
    },
    "consumer_playful": {
        "name_cn": "新消费活力 · 餐饮零售",
        "scenarios": ["餐饮连锁", "快消新品", "抖音小红书运营", "校园活动"],
        "keywords": ["餐饮", "消费", "圆体", "黄油体", "漫黑", "快乐体", "活泼"],
        "heading": "LXGW Marker Gothic",
        "subhead": "ZCOOL QingKe HuangYou",
        "body": "Microsoft YaHei",
        "num": "Anton",
        "mono": "Poppins",
        "calligraphy": "ZCOOL KuaiLe",
    },
    "warm_handcraft": {
        "name_cn": "温情社区 · 教育成长",
        "scenarios": ["成长赛道", "教育公益", "手账笔记", "社区服务"],
        "keywords": ["温情", "手写", "悠哉", "教育", "成长", "校园", "公益"],
        "heading": "LXGW WenKai GB",
        "subhead": "Yozai",
        "body": "Microsoft YaHei",
        "num": "Lato",
        "mono": "Consolas",
        "calligraphy": "Yozai",
    },
    "academic_classic": {
        "name_cn": "学术古典 · 课题答辩",
        "scenarios": ["硕博答辩", "基金汇报", "临床研究", "论文开题"],
        "keywords": ["学术", "答辩", "论文", "科研", "医院", "医学"],
        "heading": "LXGW Heart Serif",
        "subhead": "LXGW Neo ZhiSong",
        "body": "Microsoft YaHei",
        "num": "Lato",
        "mono": "JetBrains Mono",
        "calligraphy": "LXGW WenKai GB",
    },
}


def load_font_catalog() -> dict[str, Any]:
    cat_path = resolve_font_library_root() / "font_catalog.json"
    if cat_path.exists():
        try:
            return json.loads(cat_path.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {"open_fonts": [], "preinstalled_fonts": PREINSTALLED_FONTS, "recipes": FONT_RECIPES}


def resolve_font(query: str, default: str = "Microsoft YaHei") -> str:
    """Resolve Chinese/English font name or style keyword to a verified installed font family."""
    q = query.strip().lower()
    if not q:
        return default
    cat = load_font_catalog()
    for pool in (cat.get("open_fonts", []), cat.get("preinstalled_fonts", [])):
        for entry in pool:
            if q == str(entry.get("id", "")).lower() or q == str(entry.get("family", "")).lower():
                return entry.get("family", default)
            for al in entry.get("aliases", []):
                if q == al.lower():
                    return entry.get("family", default)
    for pool in (cat.get("open_fonts", []), cat.get("preinstalled_fonts", [])):
        for entry in pool:
            hay = " ".join([
                str(entry.get("display_cn", "")),
                str(entry.get("family", "")),
                " ".join(entry.get("aliases", [])),
                " ".join(entry.get("style_tags", [])),
            ]).lower()
            if q in hay:
                return entry.get("family", default)
    return default


def get_font_recipe(key_or_keyword: str) -> dict[str, Any]:
    """Return a golden font recipe by exact ID or natural Chinese keyword."""
    q = key_or_keyword.strip().lower()
    if q in FONT_RECIPES:
        return FONT_RECIPES[q]
    for rk, rec in FONT_RECIPES.items():
        hay = " ".join([rk, rec["name_cn"], " ".join(rec["scenarios"]), " ".join(rec["keywords"])]).lower()
        if q in hay:
            return rec
    return FONT_RECIPES["swiss_consulting"]


def apply_font_recipe(theme: Any, recipe_key_or_kw: str, heading_override: str = "", body_override: str = "", num_override: str = "") -> Any:
    """Return a modified ThemeConfig copy updated with the selected font recipe & overrides."""
    rec = get_font_recipe(recipe_key_or_kw)
    new_heading = resolve_font(heading_override, default=rec["heading"]) if heading_override else rec["heading"]
    new_body = resolve_font(body_override, default=rec["body"]) if body_override else rec["body"]
    new_num = resolve_font(num_override, default=rec["num"]) if num_override else rec["num"]
    new_mono = rec.get("mono", "Consolas")
    if dataclasses.is_dataclass(theme):
        return dataclasses.replace(
            theme,
            font_heading=new_heading,
            font_body=new_body,
            font_num=new_num,
            font_mono=new_mono,
        )
    return theme


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="PPT Studio 开源商用字体管理与配方工具")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_dl = sub.add_parser("download", help="下载全部 27 套 SIL OFL 开源商用字体到本地字体库目录并安装")
    p_dl.add_argument("--install", action="store_true", help="同步静默注册安装到本机 Windows 用户字体库")
    p_dl.add_argument("--force", action="store_true", help="强制重新下载")

    sub.add_parser("sync-install", help="把云盘 00_open_fonts 中已有字体全部安装注册到本机 Windows")
    sub.add_parser("list", help="列出全部已收录开源与系统安全字体及真实 Family 名")
    sub.add_parser("recipes", help="列出 10 套黄金行业字体配对方案")

    p_res = sub.add_parser("resolve", help="按中文/英文关键词解析目标字体 Family 或配方")
    p_res.add_argument("query", help="如 '得意黑' / '马善政' / '机甲' / '杂志'")
    return p


def main() -> int:
    args = build_parser().parse_args()
    if args.cmd == "download":
        download_all_fonts(install=args.install, force=args.force)
        return 0
    if args.cmd == "sync-install":
        root = resolve_font_library_root()
        cnt = 0
        for fp in sorted(root.rglob("*")):
            if fp.suffix.lower() in (".ttf", ".otf"):
                ok, fam = install_font_user(fp)
                if ok:
                    cnt += 1
                    print(f"[INSTALLED] {fp.name} -> {fam}")
        print(f"Total synced/installed: {cnt}")
        return 0
    if args.cmd == "list":
        cat = load_font_catalog()
        inst = list_installed_font_names()
        print(f"=== 开源可商用字体库 ({len(cat.get('open_fonts', []))} 族) ===")
        for e in cat.get("open_fonts", []):
            fam = e.get("family", "")
            ok = (fam.lower() in inst) or any(Path(f).stem.lower() in inst for f in e.get("files", []))
            print(f"  [{e['id']:20s}] {e['display_cn']:16s} | Family={fam:24s} | 已安装={ok} | {'·'.join(e['style_tags'][:2])}")
        print(f"=== 预装商用安全字体 ({len(cat.get('preinstalled_fonts', []))} 族) ===")
        for e in cat.get("preinstalled_fonts", []):
            print(f"  [{e['id']:20s}] {e['display_cn']:16s} | Family={e['family']}")
        return 0
    if args.cmd == "recipes":
        print("=== 10 套黄金字体配方 ===")
        for k, r in FONT_RECIPES.items():
            print(
                f"  {k:18s} | {r['name_cn']:14s} | 主标={r['heading']:20s} | 副标={r['subhead']:20s} | "
                f"正文={r['body']:16s} | 数字={r['num']:16s} | 点缀={r['calligraphy']}"
            )
        return 0
    if args.cmd == "resolve":
        fam = resolve_font(args.query, default="")
        rec = get_font_recipe(args.query)
        print(f"Query={args.query!r} -> FontFamily={fam!r} | MatchedRecipe={rec['name_cn']} ({rec})")
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
