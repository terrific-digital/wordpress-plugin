<?php
/* Plugin Name: Terrific test fixture (never install on a real site) */
if ( ! defined( 'ABSPATH' ) ) { exit; }

/** A nonce that really expired: made `$ticks` half-lives ago (WordPress accepts 0 and 1). */
function fx_old_nonce( $ticks ) {
	return substr( wp_hash( ( wp_nonce_tick( 'tf_submit' ) - $ticks ) . '|tf_submit|0|', 'nonce' ), -12, 10 );
}

// No calls to the internet. Google's token check answers from here.
add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
	if ( false !== strpos( $url, 'siteverify' ) ) {
		return array( 'headers' => array(), 'cookies' => array(), 'filename' => null, 'response' => array( 'code' => 200, 'message' => 'OK' ),
			'body' => wp_json_encode( array( 'success' => 0 === strpos( $args['body']['response'], 'good' ), 'score' => 0.9 ) ) );
	}
	return 0 === strpos( $url, 'http://127.0.0.1:' ) ? $pre : new WP_Error( 'fx', 'offline' );
}, 10, 3 );

add_filter( 'pre_option_tf_settings', function ( $v ) {
	return empty( $_COOKIE['fx_rc'] ) ? $v : array( 'recaptcha_enabled' => 1, 'recaptcha_site_key' => 'site', 'recaptcha_secret_key' => 'secret' );
}, 20 );

// tf_nonce answering like a cache that stored an old response.
add_action( 'wp_ajax_nopriv_tf_nonce', function () {
	if ( ! empty( $_SERVER['HTTP_X_FX_OLD'] ) ) { wp_send_json_success( array( 'nonce' => fx_old_nonce( (int) $_SERVER['HTTP_X_FX_OLD'] ) ) ); }
}, 1 );

add_action( 'wp_ajax_nopriv_fx_rows', function () {
	global $wpdb;
	wp_send_json( $wpdb->get_results( $wpdb->prepare( 'SELECT status, last_step, flag, data FROM ' . TF_Submissions::table() . ' WHERE data LIKE %s', '%' . $wpdb->esc_like( sanitize_text_field( $_GET['email'] ) ) . '%' ) ) );
} );

// An intent without an event, for the form that has none.
add_filter( 'terrific_forms/intents', function ( $m ) { return $m + array( 'none' => array( 'label' => 'None', 'param' => '' ) ); } );

if ( ! empty( $_GET['locale'] ) ) { add_filter( 'locale', function () { return sanitize_text_field( $_GET['locale'] ); } ); }
if ( ! empty( $_GET['own'] ) ) {
	add_filter( 'terrific_forms/i18n', function ( $t ) { return array_merge( $t, array( 'submit_error' => 'OWN ERROR', 'required' => 'OWN REQUIRED' ) ); } );
}

// The landing page: /?fx=<form>&lang=&dir=&old=1&locale=&own=1
add_action( 'template_redirect', function () {
	if ( empty( $_GET['fx'] ) ) { return; }
	$ids  = get_option( 'fx_forms' );
	$lang = isset( $_GET['lang'] ) ? ' lang="' . esc_attr( $_GET['lang'] ) . '"' : '';
	$dir  = isset( $_GET['dir'] ) ? ' dir="' . esc_attr( $_GET['dir'] ) . '"' : '';
	$form = do_shortcode( '[terrific_form id="' . (int) $ids[ $_GET['fx'] ] . '"]' );
	if ( ! empty( $_GET['old'] ) ) { wp_add_inline_script( 'tf-form', 'TF_FORM.nonce = "' . fx_old_nonce( 2 ) . '";', 'before' ); }
	echo '<!DOCTYPE html><html' . $lang . $dir . '><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fixture</title>';
	wp_head();
	echo '</head><body>' . $form; // phpcs:ignore
	wp_footer();
	echo '</body></html>';
	exit;
} );
