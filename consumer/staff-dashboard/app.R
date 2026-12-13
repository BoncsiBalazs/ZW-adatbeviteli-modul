# ZeroWaste Consumer – közétkeztetői összesítő nézet (intézményenként jogosított)
# install.packages(c('shiny','bslib','httr2','jsonlite'))

library(shiny)
library(bslib)

url <- Sys.getenv('ZW_CONSUMER_READ_URL', '')
token <- Sys.getenv('ZW_CONSUMER_STAFF_TOKEN', '')
institution <- Sys.getenv('ZW_CONSUMER_INSTITUTION', 'iskola1')

fetch_summary <- function(first_day,last_day) {
  if (!requireNamespace('httr2', quietly=TRUE)) stop('Hiányzik a httr2 csomag.')
  if (!requireNamespace('jsonlite', quietly=TRUE)) stop('Hiányzik a jsonlite csomag.')
  if (!grepl('^https://[^ ]+/functions/v1/read-responses$',url) || nchar(token)<32)
    stop('Nincs beállítva az intézményi adatkapcsolat.')
  req <- httr2::request(url) |>
    httr2::req_headers(Authorization=paste('Bearer',token)) |>
    httr2::req_url_query(mode='summary',institution_id=institution,
                         from=format(first_day,'%Y-%m-%d'),to=format(last_day,'%Y-%m-%d')) |>
    httr2::req_timeout(15)
  response <- httr2::req_perform(req)
  httr2::resp_body_json(response,simplifyVector=TRUE)
}

ui <- page_fluid(
  theme=bs_theme(version=5,bootswatch='flatly',primary='#0b6a53',base_font=font_google('Inter')),
  tags$style(HTML('body{background:#f4f7f5} .container-main{max-width:1000px;margin:2.5rem auto} .metric{background:white;border:1px solid #e1e9e4;border-radius:16px;padding:22px} h1{font-weight:750;color:#18362d}')),
  div(class='container-main',
    h1('ZeroWaste – Fogyasztói visszajelzések'),
    p('Közétkeztetői összesített eredmények · Saját intézmény'),
    layout_columns(
      dateRangeInput('period','Időszak',start=Sys.Date()-7,end=Sys.Date(),format='yyyy-mm-dd',language='hu'),
      actionButton('refresh','Frissítés',class='btn-primary'),col_widths=c(9,3)
    ),
    br(),
    layout_columns(
      div(class='metric',h4('Kitöltések'),textOutput('count')),
      div(class='metric',h4('Értékelt fogások'),textOutput('dishes')),
      div(class='metric',h4('Lekérdezés'),textOutput('when')),
      col_widths=c(4,4,4)
    ),br(),
    h3('Fogásonkénti eredmények'),
    tableOutput('results'),
    p('Az öt értékelésnél kisebb csoportokat a rendszer nem mutatja.'),
    verbatimTextOutput('status')
  )
)
server <- function(input, output, session) {
  value <- reactiveVal(NULL)
  status <- reactiveVal('Nincs még lekérdezés.')
  refresh <- function() {
    tryCatch({
      d <- fetch_summary(input$period[1],input$period[2]);value(d)
      status(paste('Frissítve:',format(Sys.time(),'%Y-%m-%d %H:%M')))
    },error=function(e){status(paste('A lekérdezés nem sikerült:',conditionMessage(e)))})
  }
  observeEvent(input$refresh, refresh(), ignoreInit=TRUE)
  observe({invalidateLater(60000,session);refresh()})
  output$count <- renderText({if (is.null(value())) '—' else if(is.null(value()$submissions)) '5-nél kevesebb' else value()$submissions})
  output$dishes <- renderText({if(is.null(value()))'—' else length(value()$dishes)})
  output$when <- renderText({format(Sys.Date(),'%Y. %m. %d.')})
  output$results <- renderTable({
    d <- value();req(!is.null(d));if(length(d$dishes)==0)return(data.frame(Megjegyzés='Nincs megjeleníthető fogás (minimum 5 értékelés szükséges).'))
    rows <- d$dishes
    if (is.data.frame(rows)) {
      data.frame(Fogás=rows$dish_name, Értékelések=rows$rating_count,
                 `Kedveltség (1–5)`=round(rows$mean_liking,2),
                 `Maradékot jelzett (%)`=rows$self_reported_leftover_pct,
                 check.names=FALSE)
    } else data.frame()
  },striped=TRUE,hover=TRUE)
  output$status <- renderText({status()})
}
shinyApp(ui,server)
