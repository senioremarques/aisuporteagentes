#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gera o relatório PDF de análise de erros de Assinatura Eletrônica HCM
Data: 29/06/2026
"""

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    HRFlowable, KeepTogether
)
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_JUSTIFY
from reportlab.platypus import PageBreak
import os

OUTPUT_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "Analise-Erros-Assinatura-Eletronica-HCM-2026-06-29.pdf"
)

# ── Cores ──────────────────────────────────────────────────────────────────
SENIOR_BLUE    = colors.HexColor("#003366")
SENIOR_LIGHT   = colors.HexColor("#0066CC")
RED_ALERT      = colors.HexColor("#CC0000")
YELLOW_WARN    = colors.HexColor("#FF8C00")
GREEN_OK       = colors.HexColor("#006633")
GRAY_BG        = colors.HexColor("#F5F5F5")
GRAY_BORDER    = colors.HexColor("#CCCCCC")
LIGHT_BLUE_BG  = colors.HexColor("#E8F0FA")
LIGHT_RED_BG   = colors.HexColor("#FFF0F0")
LIGHT_YELLOW   = colors.HexColor("#FFFBE6")
LIGHT_GREEN    = colors.HexColor("#F0FFF4")
CODE_BG        = colors.HexColor("#F0F0F0")
CODE_BORDER    = colors.HexColor("#AAAAAA")
HEADER_BG      = colors.HexColor("#002244")
TABLE_ROW_ALT  = colors.HexColor("#EFF4FB")

# ── Estilos ─────────────────────────────────────────────────────────────────
def make_styles():
    base = getSampleStyleSheet()

    def add(name, **kwargs):
        base.add(ParagraphStyle(name=name, **kwargs))

    add("DocTitle",
        fontName="Helvetica-Bold", fontSize=22,
        textColor=colors.white, alignment=TA_CENTER,
        spaceAfter=6, leading=28)

    add("DocSubtitle",
        fontName="Helvetica", fontSize=11,
        textColor=colors.HexColor("#CCDDFF"), alignment=TA_CENTER,
        spaceAfter=4, leading=16)

    add("SectionTitle",
        fontName="Helvetica-Bold", fontSize=14,
        textColor=SENIOR_BLUE, spaceBefore=14, spaceAfter=6,
        borderPad=4, leading=18)

    add("SubSectionTitle",
        fontName="Helvetica-Bold", fontSize=11,
        textColor=SENIOR_LIGHT, spaceBefore=10, spaceAfter=4,
        leading=15)

    add("BodyText2",
        fontName="Helvetica", fontSize=9.5,
        textColor=colors.HexColor("#333333"), leading=14,
        spaceAfter=4, alignment=TA_JUSTIFY)

    add("BulletItem",
        fontName="Helvetica", fontSize=9.5,
        textColor=colors.HexColor("#333333"), leading=13,
        spaceAfter=3, leftIndent=14, bulletIndent=4)

    add("MonoCode",
        fontName="Courier", fontSize=8,
        textColor=colors.HexColor("#1A1A1A"), leading=11,
        spaceAfter=2, leftIndent=10, rightIndent=10,
        backColor=CODE_BG, borderColor=CODE_BORDER,
        borderWidth=0.5, borderPad=4)

    add("AlertRed",
        fontName="Helvetica-Bold", fontSize=9.5,
        textColor=RED_ALERT, leading=13, spaceAfter=4)

    add("AlertYellow",
        fontName="Helvetica-Bold", fontSize=9.5,
        textColor=YELLOW_WARN, leading=13, spaceAfter=4)

    add("AlertGreen",
        fontName="Helvetica-Bold", fontSize=9.5,
        textColor=GREEN_OK, leading=13, spaceAfter=4)

    add("TableHeader",
        fontName="Helvetica-Bold", fontSize=9,
        textColor=colors.white, alignment=TA_CENTER, leading=12)

    add("TableCell",
        fontName="Helvetica", fontSize=8.5,
        textColor=colors.HexColor("#222222"), leading=12)

    add("TableCellBold",
        fontName="Helvetica-Bold", fontSize=8.5,
        textColor=colors.HexColor("#222222"), leading=12)

    add("TableCellMono",
        fontName="Courier", fontSize=8,
        textColor=colors.HexColor("#1A1A1A"), leading=11)

    add("SmallGray",
        fontName="Helvetica", fontSize=8,
        textColor=colors.HexColor("#888888"), leading=11)

    add("FooterStyle",
        fontName="Helvetica", fontSize=8,
        textColor=colors.HexColor("#888888"), alignment=TA_CENTER)

    return base


# ── Helpers de layout ───────────────────────────────────────────────────────
def header_box(title, subtitle, styles):
    """Caixa de cabeçalho escuro."""
    data = [[
        Paragraph(title, styles["DocTitle"]),
    ], [
        Paragraph(subtitle, styles["DocSubtitle"]),
    ]]
    t = Table(data, colWidths=[17 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), HEADER_BG),
        ("ROUNDEDCORNERS", [8]),
        ("TOPPADDING", (0, 0), (-1, 0), 16),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 14),
        ("LEFTPADDING", (0, 0), (-1, -1), 16),
        ("RIGHTPADDING", (0, 0), (-1, -1), 16),
        ("LINEBELOW", (0, 0), (-1, 0), 0.5, colors.HexColor("#334466")),
    ]))
    return t


def badge_table(items, styles):
    """Linha de badges coloridos (label, valor, cor_bg)."""
    data = [[
        Paragraph(f"<b>{label}</b><br/>{valor}", styles["TableCell"])
        for label, valor, _ in items
    ]]
    bg_colors = [c for _, _, c in items]
    w = 17 * cm / len(items)
    t = Table(data, colWidths=[w] * len(items))
    style_cmds = [
        ("GRID", (0, 0), (-1, -1), 0.5, GRAY_BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]
    for i, bg in enumerate(bg_colors):
        style_cmds.append(("BACKGROUND", (i, 0), (i, 0), bg))
    t.setStyle(TableStyle(style_cmds))
    return t


def section_header(title, icon, styles):
    return Paragraph(f"{icon}  {title}", styles["SectionTitle"])


def colored_table(headers, rows, col_widths, styles, row_colors=None):
    """Tabela com cabeçalho colorido e linhas alternadas."""
    header_row = [Paragraph(h, styles["TableHeader"]) for h in headers]
    all_rows = [header_row]
    for row in rows:
        all_rows.append([
            Paragraph(str(cell), styles["TableCell"]) if not isinstance(cell, Paragraph) else cell
            for cell in row
        ])

    t = Table(all_rows, colWidths=col_widths)
    style_cmds = [
        ("BACKGROUND", (0, 0), (-1, 0), SENIOR_BLUE),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, TABLE_ROW_ALT]),
        ("GRID", (0, 0), (-1, -1), 0.4, GRAY_BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 9),
    ]
    if row_colors:
        for row_idx, bg in row_colors.items():
            style_cmds.append(("BACKGROUND", (0, row_idx + 1), (-1, row_idx + 1), bg))
    t.setStyle(TableStyle(style_cmds))
    return t


def callout(text, style_name, bg, border_color, styles):
    """Caixa de destaque colorida."""
    data = [[Paragraph(text, styles[style_name])]]
    t = Table(data, colWidths=[17 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), bg),
        ("LINEBEFOREBEFORE", (0, 0), (-1, -1), 3, border_color),
        ("BOX", (0, 0), (-1, -1), 0.5, border_color),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("LINEBEFORE", (0, 0), (0, -1), 4, border_color),
    ]))
    return t


def code_block(lines, styles):
    """Bloco de código monoespaçado."""
    text = "<br/>".join(lines)
    data = [[Paragraph(text, styles["MonoCode"])]]
    t = Table(data, colWidths=[17 * cm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
        ("BOX", (0, 0), (-1, -1), 0.5, CODE_BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
    ]))
    return t


# ── Construção do documento ──────────────────────────────────────────────────
def build_pdf():
    styles = make_styles()
    story = []

    # ─────────────────────────────────────────────────
    # CAPA / CABEÇALHO
    # ─────────────────────────────────────────────────
    story.append(Spacer(1, 0.5 * cm))
    story.append(header_box(
        "Análise de Erros — Assinatura Eletrônica HCM",
        "Painel de Gestão  ·  Admissão Digital  ·  29/06/2026",
        styles
    ))
    story.append(Spacer(1, 0.5 * cm))

    # Badges de resumo
    story.append(badge_table([
        ("Produto", "Painel de Gestão", LIGHT_BLUE_BG),
        ("Erros (24h)", "9.065+", LIGHT_RED_BG),
        ("Ambiente", "production_alt", LIGHT_YELLOW),
        ("Início dos erros", "27/06/2026", LIGHT_YELLOW),
        ("Admissão Digital", "Sem impacto", LIGHT_GREEN),
    ], styles))

    story.append(Spacer(1, 0.6 * cm))
    story.append(HRFlowable(width="100%", thickness=1, color=GRAY_BORDER))
    story.append(Spacer(1, 0.3 * cm))

    # ─────────────────────────────────────────────────
    # SEÇÃO 1 — ERRO PRINCIPAL
    # ─────────────────────────────────────────────────
    story.append(section_header(
        "Erro 1 — Painel de Gestão: vacationmanagement (production_alt)",
        "🔴", styles
    ))

    story.append(Paragraph(
        "Serviço <b>hcm-vacation-management</b> (Spring Boot) — namespace <b>hcm</b> — módulo <b>painel</b>",
        styles["BodyText2"]
    ))
    story.append(Spacer(1, 0.2 * cm))

    # 1.1 Volume e padrão temporal
    story.append(Paragraph("1.1  Volume e Padrão Temporal", styles["SubSectionTitle"]))

    vol_rows = [
        ["27/06 ~15h (BRT)", "Primeiro spike", "~103/hora"],
        ["28/06 00h–06h", "Spike massivo — job batch noturno", "985 → 706 → 1.213 → 971 → 1.502 → 1.362"],
        ["28/06 06h–21h", "Acalmou (possível reinício do serviço)", "< 50/hora"],
        ["29/06 00h–06h", "Novo spike massivo", "1.090 → 659 → 1.060 → 637 → 1.387 → 1.167"],
        ["29/06 06h–12h", "Ainda ativo", "202 → 480 → 1.094 → 730 → 877 → 1.193"],
        ["Total 24h", "—", "9.065 erros"],
    ]
    story.append(colored_table(
        ["Período (BRT)", "Observação", "Erros/hora"],
        vol_rows,
        [3.5 * cm, 7 * cm, 6.5 * cm],
        styles,
        row_colors={5: LIGHT_RED_BG}
    ))
    story.append(Spacer(1, 0.3 * cm))

    story.append(callout(
        "⚠️  O padrão de picos noturnos (00h–06h BRT) é consistente com um job batch de "
        "processamento de recibos de férias sendo executado via RabbitMQ. Os erros acumulam "
        "enquanto o job itera sobre eventos pendentes na fila.",
        "BodyText", LIGHT_YELLOW, YELLOW_WARN, styles
    ))
    story.append(Spacer(1, 0.3 * cm))

    # Tenants afetados
    story.append(Paragraph("Tenants afetados (amostra):", styles["SubSectionTitle"]))
    tenants = [
        ["adtsacombr", "grupobarigui", "superporecatucombr"],
        ["suportehcmcombr", "sotecoagrbr", "(e outros múltiplos tenants)"],
    ]
    t_tbl = Table(tenants, colWidths=[5.6 * cm, 5.6 * cm, 5.8 * cm])
    t_tbl.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [LIGHT_BLUE_BG, colors.white]),
        ("GRID", (0, 0), (-1, -1), 0.4, GRAY_BORDER),
        ("FONTNAME", (0, 0), (-1, -1), "Courier"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
    ]))
    story.append(t_tbl)
    story.append(Spacer(1, 0.3 * cm))

    # 1.2 Mensagem de erro
    story.append(Paragraph("1.2  Mensagem de Erro", styles["SubSectionTitle"]))
    story.append(code_block([
        "ERROR  VacationReceiptReportHandler",
        "  Ocorreu um erro ao processar o evento de inserção do recibo de férias",
        "  Pendência de assinatura eletrônica do(s) documento(s) de férias não processado(s).",
        "    at VacationSignatureService.createVacationDocumentSignature(VacationSignatureService.java:227)",
        "    at VacationReceiptReportService.handleReportVacationReceiptInsert(VacationReceiptReportService.java:45)",
        "    at VacationReceiptReportHandler.singleReportVacationReceiptInsert(VacationReceiptReportHandler.java:57)",
        "",
        "Primitiva : singleReportVacationReceiptInsert",
        "Serviço   : hcm-vacation-management",
        "Módulo    : painel",
    ], styles))
    story.append(Spacer(1, 0.3 * cm))

    # 1.3 Causa raiz
    story.append(Paragraph("1.3  Causa Raiz — Fluxo de Execução", styles["SubSectionTitle"]))
    story.append(code_block([
        "Evento RabbitMQ: singleReportVacationReceiptInsert",
        "  → VacationReceiptReportHandler",
        "    → VacationReceiptReportService.handleReportVacationReceiptInsert()",
        "      → VacationSignatureService.createVacationDocumentSignature()  [try-catch genérico]",
        "          try {",
        "            getUserDataFuture().join()   // CompletableFuture — DB + payroll",
        "            createSignature()            // se usernames != empty",
        "              → createSignatureDocumentBatchService",
        "                  .createVacationSignaturePendency().join()",
        "                    → gedStubDelegate.createSignatureDocumentBatchRequest()  // HTTP → GED",
        "          } catch (Exception ex) {",
        "            throw ServiceException(UNPROCESSABLE,",
        "                   \"Pendência de assinatura eletrônica...\", ex);  // ← encobre exceção real",
        "          }",
    ], styles))
    story.append(Spacer(1, 0.2 * cm))
    story.append(callout(
        "⚡  O <b>try-catch genérico</b> em <b>createVacationDocumentSignature()</b> captura qualquer "
        "exceção e a re-lança como ServiceException, escondendo o Caused by real. "
        "A cadeia de chamadas aponta para a <b>chamada HTTP ao serviço GED (ecm-ged-backend)</b> "
        "via gedStubDelegate como ponto de falha provável.",
        "BodyText", LIGHT_RED_BG, RED_ALERT, styles
    ))
    story.append(Spacer(1, 0.4 * cm))

    # ─────────────────────────────────────────────────
    # SEÇÃO 2 — ERRO SECUNDÁRIO (JBoss)
    # ─────────────────────────────────────────────────
    story.append(HRFlowable(width="100%", thickness=0.5, color=GRAY_BORDER))
    story.append(Spacer(1, 0.2 * cm))
    story.append(section_header(
        "Erro 2 — Painel de Gestão: hcm-api JBoss (production)",
        "🟡", styles
    ))

    story.append(Paragraph(
        "Monolito legado JBoss/WildFly — <b>VacationAPI.getMyVacations()</b> — ambiente production",
        styles["BodyText2"]
    ))
    story.append(Spacer(1, 0.2 * cm))

    err2_rows = [
        ["Volume", "12 erros nas últimas 24h (sporádico)"],
        ["Método", "VacationAPI.getMyVacations()"],
        ["Exceção", "VacationmanagementException: Erro ao enviar a mensagem"],
        ["Kong / Gateway", "504 Gateway Timeout (30.003ms) em isVacationPolicyEnableVacationApprovalLimitDays"],
        ["Impacto", "Colaboradores não conseguem visualizar férias no Painel"],
    ]
    t2 = Table(err2_rows, colWidths=[4 * cm, 13 * cm])
    t2.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [LIGHT_YELLOW, colors.white]),
        ("GRID", (0, 0), (-1, -1), 0.4, GRAY_BORDER),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    story.append(t2)
    story.append(Spacer(1, 0.2 * cm))

    story.append(callout(
        "📌  O monolito legado não consegue chamar o serviço <b>vacationmanagement</b> via mensageria "
        "('Erro ao enviar a mensagem'). Os timeouts de 30s no Kong (<b>504</b>) confirmam que o serviço "
        "de férias está lento/travado — provavelmente sobrecarregado pelos 9.000+ erros de assinatura "
        "que consomem threads e recursos. Os dois erros estão correlacionados.",
        "BodyText", LIGHT_YELLOW, YELLOW_WARN, styles
    ))

    story.append(Spacer(1, 0.4 * cm))

    # ─────────────────────────────────────────────────
    # SEÇÃO 3 — ADMISSÃO DIGITAL
    # ─────────────────────────────────────────────────
    story.append(HRFlowable(width="100%", thickness=0.5, color=GRAY_BORDER))
    story.append(Spacer(1, 0.2 * cm))
    story.append(section_header(
        "Admissão Digital (Onboarding) — Análise de Impacto",
        "🟢", styles
    ))

    story.append(callout(
        "✅  Nenhum erro de assinatura eletrônica identificado nos logs das últimas 24h "
        "para os serviços do Onboarding (onboarding-backend, digital-hiring-*).",
        "AlertGreen", LIGHT_GREEN, GREEN_OK, styles
    ))
    story.append(Spacer(1, 0.2 * cm))

    story.append(Paragraph(
        "Motivo do não-impacto: O <b>onboarding-backend</b> utiliza um fluxo de assinatura "
        "diferente — baseado em envelopes GED via <b>InviteModelElectronicSignature</b> — "
        "e <b>não passa pelo createSignatureDocumentBatch</b> que está falhando no vacationmanagement. "
        "Releases recentes do onboarding (3.8.0 e 3.8.1, de 24–26/06) são sobre aceite de "
        "termos/privacidade, sem relação com assinatura de documentos.",
        styles["BodyText2"]
    ))

    story.append(Spacer(1, 0.4 * cm))

    # ─────────────────────────────────────────────────
    # SEÇÃO 4 — RELEASES SUSPEITOS
    # ─────────────────────────────────────────────────
    story.append(PageBreak())
    story.append(section_header(
        "Releases Potencialmente Causadores (25–26/06/2026)",
        "🚨", styles
    ))

    story.append(Paragraph(
        "Todos os releases abaixo foram deployados <b>2 dias antes do início dos spikes (27/06/2026)</b>. "
        "O tempo de propagação é consistente com deploys que afetam processamento batch assíncrono.",
        styles["BodyText2"]
    ))
    story.append(Spacer(1, 0.2 * cm))

    rel_rows = [
        ["vacation-management-backend", "5.1.2", "25/06", "HCMARQ-384 — Suporte nomenclatura de tenants\nhcm-database-migration: 3.36.1 → 4.0.0 (major bump)", "🟡 Suspeito 2"],
        ["ecm-ged-backend", "7.18.3", "25/06", "TECARQ-2330 — Troca de imagem Docker base", "🟢 Baixo risco"],
        ["ecm-ged-backend", "7.19.0", "25/06", "TECDOC-4729 — sign-client: 2.12.14 → 2.15.0\nsynchronizeEnvelopeDocuments (GED↔Sign sync)", "🔴 Principal suspeito"],
        ["sign-backend", "2.15.0", "25/06", "TECDOC-4729 — Primitiva addEnvelopeDocuments\n(fix docs no GED/Sign)", "🟡 Suspeito"],
        ["sign-backend", "2.15.1", "26/06", "TECARQ-2330 — Troca de imagem Docker base", "🟢 Baixo risco"],
    ]

    # Formatar com estilos
    def fmt_rows(rows, styles):
        out = []
        for r in rows:
            srv   = Paragraph(r[0], styles["TableCellMono"])
            ver   = Paragraph(r[1], styles["TableCellBold"])
            dt    = Paragraph(r[2], styles["TableCell"])
            desc  = Paragraph(r[3].replace("\n", "<br/>"), styles["TableCell"])
            nivel = Paragraph(r[4], styles["TableCellBold"])
            out.append([srv, ver, dt, desc, nivel])
        return out

    rel_tbl = Table(
        [
            [
                Paragraph("Serviço", styles["TableHeader"]),
                Paragraph("Versão", styles["TableHeader"]),
                Paragraph("Data", styles["TableHeader"]),
                Paragraph("Mudança", styles["TableHeader"]),
                Paragraph("Risco", styles["TableHeader"]),
            ]
        ] + fmt_rows(rel_rows, styles),
        colWidths=[3.8 * cm, 1.5 * cm, 1.4 * cm, 7.5 * cm, 2.8 * cm]
    )
    rel_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), SENIOR_BLUE),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, TABLE_ROW_ALT]),
        ("BACKGROUND", (0, 3), (-1, 3), colors.HexColor("#FFECEC")),  # ecm-ged 7.19.0
        ("GRID", (0, 0), (-1, -1), 0.4, GRAY_BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("FONTSIZE", (0, 0), (-1, 0), 9),
    ]))
    story.append(rel_tbl)
    story.append(Spacer(1, 0.3 * cm))

    # Análise de cada suspeito
    story.append(Paragraph("4.1  Principal Suspeito — ecm-ged-backend v7.19.0", styles["SubSectionTitle"]))
    story.append(callout(
        "🔴  <b>ecm-ged-backend v7.19.0</b> atualizou o <b>sign-client de 2.12.14 → 2.15.0</b> "
        "(3 minor versions de salto) e introduziu <b>synchronizeEnvelopeDocuments</b> para "
        "sincronizar documentos GED↔Sign. Se o contrato da API de <b>createSignatureDocumentBatch</b> "
        "foi alterado na versão 2.15.0 do sign-client, ou se a lógica interna de criação de "
        "pendências mudou, a chamada que o <b>vacationmanagement</b> faz ao GED falha, causando "
        "a CompletionException encoberta pelo try-catch.",
        "BodyText", LIGHT_RED_BG, RED_ALERT, styles
    ))
    story.append(Spacer(1, 0.2 * cm))

    story.append(Paragraph("4.2  Segundo Suspeito — vacation-management-backend v5.1.2", styles["SubSectionTitle"]))
    story.append(callout(
        "🟡  <b>HCMARQ-384</b> alterou a normalização de nomes de tenants e atualizou "
        "o <b>hcm-database-migration de 3.36.1 → 4.0.0</b> (major version). "
        "Um major bump em migrations pode ter alterado a estrutura de tabelas consultadas "
        "em <b>getUserNameDataByEmployeeId</b> — que faz JOIN entre <b>useraccount</b>, <b>tenant</b> "
        "e <b>employee</b> usando o schema name do tenant como parâmetro SQL. "
        "Se o <b>TenantNameNormalizer.quoteIdentifier()</b> passou a retornar um formato diferente, "
        "o parâmetro na cláusula <i>WHERE ua.tenant = ?</i> pode não bater com os dados do banco.",
        "BodyText", LIGHT_YELLOW, YELLOW_WARN, styles
    ))

    story.append(Spacer(1, 0.4 * cm))

    # ─────────────────────────────────────────────────
    # SEÇÃO 5 — CORRELAÇÃO TEMPORAL
    # ─────────────────────────────────────────────────
    story.append(HRFlowable(width="100%", thickness=0.5, color=GRAY_BORDER))
    story.append(Spacer(1, 0.2 * cm))
    story.append(section_header("Correlação Temporal dos Eventos", "📅", styles))

    timeline_rows = [
        ["25/06/2026", "Deploy", "vacation-management-backend 5.1.2 + ecm-ged-backend 7.19.0 + sign-backend 2.15.0"],
        ["26/06/2026", "Deploy", "sign-backend 2.15.1 + ecm-ged-backend 7.18.3 (Docker image)"],
        ["27/06/2026 ~15h", "⚠️ Início", "Primeiros spikes de erro (103/hora) — 2 dias após os deploys"],
        ["28/06/2026 00h", "🔴 Spike", "Pico massivo: 985 → 1.502 erros/hora (job batch noturno)"],
        ["28/06/2026 06h", "↓ Redução", "Serviço possivelmente reiniciado / job batch concluído"],
        ["29/06/2026 00h", "🔴 Spike", "Novo pico massivo: 1.090 → 1.387 erros/hora (2º ciclo batch)"],
        ["29/06/2026 (agora)", "🔴 Ativo", "9.065 erros nas últimas 24h — problema persiste"],
    ]
    story.append(colored_table(
        ["Data/Hora (BRT)", "Evento", "Detalhe"],
        timeline_rows,
        [3.5 * cm, 2.5 * cm, 11 * cm],
        styles,
        row_colors={2: LIGHT_YELLOW, 3: LIGHT_RED_BG, 5: LIGHT_RED_BG, 6: LIGHT_RED_BG}
    ))

    story.append(Spacer(1, 0.4 * cm))

    # ─────────────────────────────────────────────────
    # SEÇÃO 6 — RESUMO EXECUTIVO
    # ─────────────────────────────────────────────────
    story.append(HRFlowable(width="100%", thickness=0.5, color=GRAY_BORDER))
    story.append(Spacer(1, 0.2 * cm))
    story.append(section_header("Resumo Executivo", "📋", styles))

    summary_rows = [
        ["Produto impactado", "Painel de Gestão — Assinatura de Recibos de Férias"],
        ["Serviço principal", "hcm-vacation-management (Spring Boot) — namespace hcm"],
        ["Serviço secundário", "hcm-api JBoss (monolito legado) — getMyVacations"],
        ["Volume de erros", "9.065+ erros nas últimas 24h (apenas principal)"],
        ["Início dos erros", "27/06/2026 — 2 dias após releases de 25/06"],
        ["Padrão", "Spikes na madrugada (job batch) + erros contínuos diurno"],
        ["Admissão Digital", "✅ NÃO impactada — fluxo de assinatura diferente"],
        ["Release mais suspeito", "ecm-ged-backend v7.19.0 — sign-client 2.12.14 → 2.15.0"],
        ["Segundo suspeito", "vacation-management-backend v5.1.2 — hcm-database-migration 4.0.0"],
        ["Causa técnica", "Exception na chamada GED encoberta por try-catch genérico"],
    ]

    s_tbl = Table(summary_rows, colWidths=[5 * cm, 12 * cm])
    s_tbl.setStyle(TableStyle([
        ("ROWBACKGROUNDS", (0, 0), (-1, -1), [LIGHT_BLUE_BG, colors.white]),
        ("GRID", (0, 0), (-1, -1), 0.4, GRAY_BORDER),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        # Linha Admissão Digital verde
        ("BACKGROUND", (0, 6), (-1, 6), LIGHT_GREEN),
        # Linha release suspeito vermelha
        ("BACKGROUND", (0, 7), (-1, 7), LIGHT_RED_BG),
    ]))
    story.append(s_tbl)

    story.append(Spacer(1, 0.5 * cm))
    story.append(HRFlowable(width="100%", thickness=1, color=GRAY_BORDER))
    story.append(Spacer(1, 0.2 * cm))
    story.append(Paragraph(
        "Gerado automaticamente via análise de logs Kibana (Elasticsearch) · Senior HCM Platform · 29/06/2026",
        styles["FooterStyle"]
    ))

    # ── Build ────────────────────────────────────────
    doc = SimpleDocTemplate(
        OUTPUT_PATH,
        pagesize=A4,
        rightMargin=2 * cm,
        leftMargin=2 * cm,
        topMargin=2 * cm,
        bottomMargin=2 * cm,
        title="Análise Erros Assinatura Eletrônica HCM",
        author="GitHub Copilot — Senior HCM Platform",
        subject="Análise de Erros — Assinatura Eletrônica — 29/06/2026",
    )
    doc.build(story)
    print(f"PDF gerado: {OUTPUT_PATH}")


if __name__ == "__main__":
    build_pdf()

