use crate::log_line::write_event_line;

pub(crate) fn log_business_warning(event: &str, fields: &[(&str, String)]) {
    let mut fields_with_level = vec![("level", "warn".to_owned())];
    fields_with_level.extend_from_slice(fields);
    write_event_line(event, &fields_with_level);
}

#[cfg(test)]
mod tests;
