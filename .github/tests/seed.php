<?php
// Installs the fixture site and creates its forms. Usage: php seed.php <site dir>
define( 'WP_INSTALLING', true );
$_SERVER['HTTP_HOST'] = '127.0.0.1'; $_SERVER['SERVER_PROTOCOL'] = 'HTTP/1.1';
require $argv[1] . '/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/upgrade.php';
require_once ABSPATH . 'wp-admin/includes/plugin.php';
wp_install( 'Fixture', 'admin', 'admin@example.com', true, '', wp_generate_password() );
$r = activate_plugin( 'terrific-digital/terrific-digital.php' );
if ( is_wp_error( $r ) ) { fwrite( STDERR, $r->get_error_message() . "\n" ); exit( 1 ); }

$f = function ( $type, $key, $label, $more = array() ) {
	return array_merge( array( 'id' => 'f_' . $key, 'type' => $type, 'key' => $key, 'label' => $label ), $more );
};
$name  = $f( 'text', 'name', 'Name', array( 'required' => true ) );
$email = $f( 'email', 'email', 'Email', array( 'required' => true ) );
$steps = array(
	array( 'title' => 'One', 'fields' => array( $name, $email ) ),
	array( 'title' => 'Two', 'fields' => array( $f( 'text', 'company', 'Company' ) ) ),
);
$opts  = array( array( 'label' => 'A', 'value' => 'a' ), array( 'label' => 'B', 'value' => 'b' ) );
$forms = array(
	'single'   => array( 'type' => 'regular', 'steps' => array( $steps[0] ) ),
	'nointent' => array( 'type' => 'regular', 'steps' => array( $steps[0] ) ),
	'hebrew'   => array( 'type' => 'regular', 'steps' => array( array( 'title' => '', 'fields' => array(
		$f( 'text', 'name', 'שם', array( 'required' => true ) ), $f( 'email', 'email', 'אימייל', array( 'required' => true ) ) ) ) ) ),
	'multi'    => array( 'type' => 'multistep', 'steps' => $steps ),
	'early'    => array( 'type' => 'multistep', 'steps' => $steps, 'submission_step' => 1 ),
	'rules'    => array( 'type' => 'regular', 'steps' => array( array( 'title' => '', 'fields' => array(
		$name,
		$f( 'email', 'email', 'Email' ),
		$f( 'email', 'work', 'Work email', array( 'block_free' => true ) ),
		$f( 'text', 'short', 'Short', array( 'minlength' => 3 ) ),
		$f( 'text', 'long', 'Long', array( 'maxlength' => 5 ) ),
		$f( 'number', 'low', 'Low', array( 'min' => 10 ) ),
		$f( 'number', 'high', 'High', array( 'max' => 20 ) ),
		$f( 'date', 'after', 'After', array( 'min_from_today' => 1 ) ),
		$f( 'date', 'before', 'Before', array( 'max_from_today' => 1 ) ),
		$f( 'radio', 'pick', 'Pick', array( 'required' => true, 'options' => $opts ) ),
	) ) ) ),
);
$ids = array();
foreach ( $forms as $slug => $def ) {
	$id = wp_insert_post( array( 'post_type' => TF_CPT, 'post_status' => 'publish', 'post_title' => $slug ) );
	TF_Forms::save( $id, array(
		'definition'  => wp_json_encode( TF_Builder::sanitize_def( $def ) ),
		'intent'      => 'nointent' === $slug ? 'none' : 'lead',
		'submit_text' => 'hebrew' === $slug ? 'שליחה' : 'Send',
		'actions'     => wp_json_encode( array(
			array( 'type' => 'webhook', 'enabled' => true, 'config' => array( 'source' => 'custom', 'url' => 'http://127.0.0.1:' . FX_PORT . '/fx-hook', 'trigger' => 'final' ) ),
			array( 'type' => 'datalayer', 'enabled' => true, 'config' => array( 'event' => 'fx_custom' ) ),
		) ),
	) );
	tf_ensure_form_id( $id );
	$ids[ $slug ] = $id;
}
update_option( 'fx_forms', $ids );
echo 'plugin ' . TD_VERSION . ', forms ' . wp_json_encode( $ids ) . "\n";
