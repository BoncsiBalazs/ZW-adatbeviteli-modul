# ZeroWaste Consumer – kutatói export híd a döntéstámogatóhoz.
# Nem módosítja a meglévő raw_fogyasztoi.xlsx vagy eseményadatokat.
# Szükséges: install.packages(c('httr2','jsonlite'))

zw_consumer_export <- function(
  destination = file.path('data_raw','consumer_cloud'),
  from = Sys.Date() - 30,
  to = Sys.Date(),
  institution_id = NULL,
  url = Sys.getenv('ZW_CONSUMER_READ_URL', ''),
  token = Sys.getenv('ZW_CONSUMER_RESEARCH_TOKEN', '')
) {
  if (!requireNamespace('httr2', quietly = TRUE)) stop('Hiányzik a httr2 csomag.')
  if (!requireNamespace('jsonlite', quietly = TRUE)) stop('Hiányzik a jsonlite csomag.')
  if (!grepl('^https://[^ ]+/functions/v1/read-responses$', url)) stop('Érvénytelen ZW_CONSUMER_READ_URL.')
  if (nchar(token) < 32) stop('Hiányzó ZW_CONSUMER_RESEARCH_TOKEN.')
  from <- format(as.Date(from), '%Y-%m-%d')
  to <- format(as.Date(to), '%Y-%m-%d')
  if (is.na(from) || is.na(to) || from > to) stop('Érvénytelen dátumtartomány.')

  `%||%` <- function(a,b) if (is.null(a) || length(a)==0) b else a
  items <- list()
  offset <- 0L
  repeat {
    request <- httr2::request(url) |>
      httr2::req_headers(Authorization = paste('Bearer', token)) |>
      httr2::req_url_query(mode = 'export', from = from, to = to, limit = 200, offset = offset)
    if (!is.null(institution_id) && nzchar(institution_id))
      request <- httr2::req_url_query(request, institution_id = institution_id)
    response <- httr2::req_perform(request)
    body <- httr2::resp_body_json(response, simplifyVector = FALSE)
    if (!is.list(body$items)) stop('A válasz nem tartalmaz exportálható adatokat.')
    items <- c(items, body$items)
    if (is.null(body$next_offset)) break
    offset <- as.integer(body$next_offset)
    if (offset > 100000L) stop('Az export túl nagy; bontsd kisebb dátumtartományra.')
  }
  # Idempotens: minden kitöltés egyetlen egyszer szerepel a kimenetben.
  if (length(items)) {
    ids <- vapply(items, function(x) as.character(x$submission_id %||% ''), character(1))
    items <- items[!duplicated(ids)]
  }
  fld <- function(x,key,default=NA_character_) {
    val <- x[[key]]
    if (is.null(val)||length(val)==0)return(default)
    if(is.logical(val))return(as.character(val))
    as.character(val[[1]])
  }
  flag <- function(x,k) isTRUE((x$flags %||% list())[[k]])
  eval_num <- function(v) if (is.null(v)||!length(v)||identical(v,0)) NA_integer_ else suppressWarnings(as.integer(v))
  submission_cols <- c('submission_id','created_at','meal_date','meal_type','institution_id','mode','participant_code','gender','birth_year','full','kitchen_note')
  rating_cols <- c('submission_id','institution_id','meal_date','meal_type','course','dish_name','dish_id','dish_match','consumed','familiar','appearance','smell','taste','overall','salt_jar_1_5','fat_jar_1_5','flag_salty','flag_warm','flag_enough','flag_leftover','flag_repeat','note_appearance','note_smell','note_taste','want','avoid')
  cata_cols <- c('submission_id','institution_id','meal_date','course','dish_name','dish_id','descriptor_id','selected')
  subrows <- list();ratingrows <- list();catarows <- list()
  for (item in items) {
    r <- item$payload
    if (!is.list(r)) next
    sid <- fld(r,'submission_id'); inst <- fld(r,'institution_id');dt<-fld(r,'meal_date')
    subrows[[length(subrows)+1]] <- list(submission_id=sid,created_at=fld(item,'submitted_at'),meal_date=dt,
      meal_type=fld(r,'meal_type'),institution_id=inst,mode=fld(r,'mode'),
      participant_code=fld(r,'participant_code'),gender=fld(r,'gender'),birth_year=fld(r,'birth_year'),
      full=fld(r,'full'),kitchen_note=fld(r,'kitchen_note'))
    for (d in (r$ratings %||% list())) {
      entry <- list(submission_id=sid,institution_id=inst,meal_date=dt,meal_type=fld(r,'meal_type'),
        course=fld(d,'course'),dish_name=fld(d,'dish_name'),dish_id=fld(d,'dish_id'),
        dish_match=fld(d,'dish_match'),consumed=fld(d,'consumed'),familiar=fld(d,'familiar'),
        appearance=eval_num(d$appearance),smell=eval_num(d$smell),taste=eval_num(d$taste),
        overall=eval_num(d$overall),salt_jar_1_5=fld(d,'salt'),fat_jar_1_5=fld(d,'fat'),
        flag_salty=flag(d,'salty'),flag_warm=flag(d,'warm'),flag_enough=flag(d,'enough'),
        flag_leftover=flag(d,'leftover'),flag_repeat=flag(d,'repeat'),
        note_appearance=fld(d$notes %||% list(),'appearance'),
        note_smell=fld(d$notes %||% list(),'smell'),note_taste=fld(d$notes %||% list(),'taste'),
        want=fld(d,'want'),avoid=fld(d,'avoid'))
      ratingrows[[length(ratingrows)+1]] <- entry
      for (attr in (d$cata %||% list())) {
        catarows[[length(catarows)+1]] <- list(submission_id=sid,institution_id=inst,meal_date=dt,
          course=fld(d,'course'),dish_name=fld(d,'dish_name'),dish_id=fld(d,'dish_id'),
          descriptor_id=as.character(attr),selected=1L)
      }
    }
  }
  to_df <- function(rows,cols) {
    if (!length(rows)) return(as.data.frame(setNames(rep(list(character()),length(cols)),cols),stringsAsFactors=FALSE))
    as.data.frame(do.call(rbind,lapply(rows,function(x) setNames(lapply(cols,function(k) x[[k]] %||% NA),cols))),stringsAsFactors=FALSE)
  }
  dir.create(destination, recursive=TRUE, showWarnings=FALSE)
  outputs <- list(zwconsumer_submissions=to_df(subrows,submission_cols),
                  zwconsumer_ratings=to_df(ratingrows,rating_cols),
                  zwconsumer_cata=to_df(catarows,cata_cols))
  for(n in names(outputs)) write.table(outputs[[n]],file=file.path(destination,paste0(n,'.csv')),
                                      row.names=FALSE,col.names=TRUE,sep=';',quote=TRUE,
                                      fileEncoding='UTF-8',na='')
  message('Consumer szinkron: ',length(items),' kitöltés; ',nrow(outputs$zwconsumer_ratings),' fogás; ',
          nrow(outputs$zwconsumer_cata),' CATA-jelölés. Export: ',normalizePath(destination))
  invisible(outputs)
}

# Példa:
# source('R/zw_consumer_sync.R')
# zw_consumer_export(destination='Inditas/data_raw/consumer_cloud', from='2026-12-01')
